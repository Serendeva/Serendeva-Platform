import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  AUTH_EVENT_TYPE,
  type AuthResponse,
  type ChangePasswordInput,
  type Role,
} from '@serendeva/types';
import {
  PASSWORD_RESET_EVENT,
  type PasswordResetEvent,
} from '../../../common/events/password-reset.event';
import { isRecordNotFound } from '../../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  PasswordUnchangedException,
  ReauthenticationFailedException,
} from '../exceptions/auth.exceptions';
import { EMAIL_SERVICE, type EmailService } from './email.service';
import { PasswordService } from './password.service';
import { ReauthService } from './reauth.service';
import { TokenService } from './token.service';
import { assertPasswordAcceptable } from '../password-policy';

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  isVerified: true,
} as const;

/** Where the request came from, kept on the audit row. */
export interface RequestContext {
  readonly ip?: string;
  readonly userAgent?: string;
}

/**
 * `POST /auth/change-password` (SECURITY.md §2.4): a signed-in user swaps their password for a new one.
 * The current password is proven first (the same step, backoff and answers as account deletion), then
 * every session ends and the caller is handed a fresh one, so the device that asked stays signed in and
 * every other device has to sign in again.
 */
@Injectable()
export class PasswordChangeService {
  private readonly logger = new Logger(PasswordChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reauth: ReauthService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly events: EventEmitter2,
    @Inject(EMAIL_SERVICE) private readonly email: EmailService,
  ) {}

  async change(
    userId: string,
    input: ChangePasswordInput,
    context: RequestContext = {},
  ): Promise<AuthResponse> {
    // Cheap, and settled before any hashing or failed-attempt counting: it needs no proof to answer.
    if (input.newPassword === input.currentPassword) throw new PasswordUnchangedException();
    assertPasswordAcceptable(input.newPassword);

    await this.reauth.confirm(userId, { password: input.currentPassword });

    const passwordHash = await this.passwords.hash(input.newPassword);
    // One transaction: a crash cannot leave the new password with the old sessions still alive.
    let user;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const row = await tx.user.update({
          where: { id: userId },
          data: { passwordHash },
          select: PUBLIC_USER_SELECT,
        });
        await this.tokens.revokeAllForUser(userId, tx);
        await tx.authEvent.create({
          data: {
            userId,
            type: AUTH_EVENT_TYPE.PASSWORD_CHANGE,
            ip: context.ip,
            userAgent: context.userAgent,
          },
        });
        return row;
      });
    } catch (err) {
      // The account was erased between the proof and the write: answer like any failed confirmation.
      if (isRecordNotFound(err)) throw new ReauthenticationFailedException();
      throw err;
    }

    // After the revoke, or the fresh pair would be revoked with the old ones.
    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    await this.forgetDevices(userId);
    await this.notify(user.id, user.email);

    return { user: { ...user, role: user.role as Role }, ...pair };
  }

  /**
   * Same announcement as a reset: whoever held the signed-in phones may not be the owner, so they stop
   * being pushed to. Awaited (unlike a reset, the phone that asked is signed in again and registers its
   * token as soon as it has our answer, which a cleanup still running would then delete), and a failing
   * listener must not fail a change that already happened.
   */
  private async forgetDevices(userId: string): Promise<void> {
    try {
      await this.events.emitAsync(PASSWORD_RESET_EVENT, { userId } satisfies PasswordResetEvent);
    } catch (err) {
      this.logger.warn(`Could not announce the password change of ${userId}: ${String(err)}`);
    }
  }

  /** Best effort: the password is already changed, so a mail failure must not fail the request. */
  private async notify(userId: string, to: string): Promise<void> {
    try {
      await this.email.sendPasswordChangedEmail(to);
    } catch (err) {
      this.logger.warn(`Could not send the password-changed notice to ${userId}: ${String(err)}`);
    }
  }
}
