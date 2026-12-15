import * as crypto from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AUTH_EVENT_TYPE } from '@serendeva/types';
import {
  PASSWORD_RESET_EVENT,
  type PasswordResetEvent,
} from '../../../common/events/password-reset.event';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { EMAIL_SERVICE, type EmailService } from './email.service';
import {
  EmailDeliveryFailedException,
  InvalidVerificationTokenException,
  InvalidPasswordResetTokenException,
} from '../exceptions/auth.exceptions';
import { assertPasswordAcceptable } from '../password-policy';

const VERIFY_TTL_SECONDS = 24 * 60 * 60;
const RESET_TTL_SECONDS = 30 * 60;

function verifyKey(userId: string): string {
  return `auth:verify:${userId}`;
}
function resetKey(userId: string): string {
  return `auth:pwreset:${userId}`;
}
function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Issues and consumes Redis-backed, single-use email-verification and password-reset
 * tokens (SECURITY.md §2.4), and sends the resulting link via the injected `EmailService`
 * port -- the raw token never leaves this service or reaches an HTTP response body.
 */
@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);
  private readonly webOrigin: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    @Inject(EMAIL_SERVICE) private readonly email: EmailService,
    config: ConfigService,
    private readonly events: EventEmitter2,
  ) {
    this.webOrigin = config.get<string>('app.webOrigin') ?? 'http://localhost:3000';
  }

  /**
   * Issues a token and mails the link without waiting for the mail provider: registration has already
   * created the account, so a slow or failing provider must neither delay nor fail it (a retry would only
   * meet `USER_EMAIL_EXISTS`). The user can always ask again through `resendEmailVerification`.
   */
  async requestEmailVerification(
    userId: string,
    email: string,
    ip?: string,
    userAgent?: string,
  ): Promise<void> {
    const link = await this.issueVerificationLink(userId, email, ip, userAgent);
    this.sendInBackground('verification', userId, () =>
      this.email.sendVerificationEmail(email, link),
    );
  }

  /**
   * Idempotent: a no-op (still returns normally) if the caller's account is already verified. The user
   * asked for this mail explicitly, so unlike the other sends it waits, and a failure is reported
   * (`503 EMAIL_DELIVERY_FAILED`) instead of leaving them waiting for a message that was never sent.
   */
  async resendEmailVerification(userId: string, ip?: string, userAgent?: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.isVerified) return;
    const link = await this.issueVerificationLink(user.id, user.email, ip, userAgent);
    try {
      await this.email.sendVerificationEmail(user.email, link);
    } catch (err) {
      this.logger.warn(`Could not send the verification email to user ${userId}: ${String(err)}`);
      throw new EmailDeliveryFailedException();
    }
  }

  private async issueVerificationLink(
    userId: string,
    email: string,
    ip?: string,
    userAgent?: string,
  ): Promise<string> {
    const token = generateToken();
    await this.cache.client.set(verifyKey(userId), hashToken(token), 'EX', VERIFY_TTL_SECONDS);
    await this.prisma.authEvent.create({
      data: { userId, type: AUTH_EVENT_TYPE.EMAIL_VERIFICATION, ip, userAgent },
    });

    const link = new URL('/verify-email', this.webOrigin);
    link.searchParams.set('email', email);
    link.searchParams.set('token', token);
    return link.toString();
  }

  /**
   * Starts a send and returns at once; a failure is logged, never thrown. The message holds the user id
   * and the provider's error text (no address, no link: `EmailDeliveryError` carries neither).
   */
  private sendInBackground(what: string, userId: string, send: () => Promise<void>): void {
    new Promise<void>((resolve) => resolve(send())).catch((err: unknown) => {
      this.logger.warn(`Could not send the ${what} email to user ${userId}: ${String(err)}`);
    });
  }

  async consumeEmailVerification(email: string, token: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new InvalidVerificationTokenException();

    const stored = await this.cache.client.get(verifyKey(user.id));
    if (!stored || stored !== hashToken(token)) throw new InvalidVerificationTokenException();

    await this.cache.client.del(verifyKey(user.id));
    await this.prisma.user.update({ where: { id: user.id }, data: { isVerified: true } });
    await this.prisma.authEvent.updateMany({
      where: { userId: user.id, type: AUTH_EVENT_TYPE.EMAIL_VERIFICATION, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }

  /**
   * Always resolves without throwing -- SECURITY.md §2.4: never reveal account existence. The mail is sent
   * in the background: waiting for the provider would make the answer slower (and, on a failure, different)
   * for an account that exists than for one that does not.
   */
  async requestPasswordReset(email: string, ip?: string, userAgent?: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return;

    const token = generateToken();
    await this.cache.client.set(resetKey(user.id), hashToken(token), 'EX', RESET_TTL_SECONDS);
    await this.prisma.authEvent.create({
      data: { userId: user.id, type: AUTH_EVENT_TYPE.PASSWORD_RESET, ip, userAgent },
    });

    const link = new URL('/reset-password', this.webOrigin);
    link.searchParams.set('email', email);
    link.searchParams.set('token', token);
    this.sendInBackground('password reset', user.id, () =>
      this.email.sendPasswordResetEmail(email, link.toString()),
    );
  }

  async consumePasswordReset(email: string, token: string, newPassword: string): Promise<void> {
    // Before the single-use token is spent: a refused password must leave the link usable.
    assertPasswordAcceptable(newPassword);

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new InvalidPasswordResetTokenException();

    const stored = await this.cache.client.get(resetKey(user.id));
    if (!stored || stored !== hashToken(token)) throw new InvalidPasswordResetTokenException();

    await this.cache.client.del(resetKey(user.id));
    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await this.prisma.authEvent.updateMany({
      where: { userId: user.id, type: AUTH_EVENT_TYPE.PASSWORD_RESET, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.tokens.revokeAllForUser(user.id); // SECURITY.md §2.4 -- revoke all refresh-token families
    // Whoever reset the password may not be whoever held the phones signed in: they stop being pushed to.
    this.events.emit(PASSWORD_RESET_EVENT, { userId: user.id } satisfies PasswordResetEvent);
  }
}
