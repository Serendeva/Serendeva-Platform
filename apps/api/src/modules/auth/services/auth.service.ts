import { Injectable } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import type { AuthResponse, LoginInput, PublicUser, RegisterInput, Role } from '@serendeva/types';
import { isRecordNotFound } from '../../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { DUMMY_PASSWORD_HASH } from '../auth.constants';
import { LoginAttemptService } from './login-attempt.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { VerificationService } from './verification.service';
import type { RequestContext } from './password-change.service';
import {
  AccountSuspendedException,
  EmailAlreadyRegisteredException,
  InvalidCredentialsException,
} from '../exceptions/auth.exceptions';
import { isSwitchedOff } from '../account-state';
import { assertPasswordAcceptable } from '../password-policy';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly attempts: LoginAttemptService,
    private readonly verification: VerificationService,
  ) {}

  /** `context` is who asked: its IP and user agent go on the verification `AuthEvent` (#309). */
  async register(input: RegisterInput, context: RequestContext = {}): Promise<AuthResponse> {
    // Cheap and public: settled before any lookup or hashing.
    assertPasswordAcceptable(input.password);

    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new EmailAlreadyRegisteredException();

    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.createUser(input, passwordHash);

    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    await this.verification.requestEmailVerification(
      user.id,
      user.email,
      context.ip,
      context.userAgent,
    );
    return { user: this.toPublicUser(user), ...pair };
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user) {
      // Run a dummy verify so this path costs the same as the wrong-password path below —
      // otherwise the fast-fail here is a timing oracle for account existence.
      await this.passwords.verify(DUMMY_PASSWORD_HASH, input.password);
      throw new InvalidCredentialsException();
    }

    if (!user.passwordHash) {
      // Same timing-equalization concern as the unknown-user branch above: a Google-only
      // account (no passwordHash) must not reject faster than a real wrong-password attempt,
      // or the latency itself reveals "this account exists and has no password" to a prober.
      await this.passwords.verify(DUMMY_PASSWORD_HASH, input.password);
      throw new InvalidCredentialsException();
    }

    await this.attempts.enforceBackoff(user.id);

    const valid = await this.passwords.verify(user.passwordHash, input.password);
    if (!valid) {
      await this.attempts.recordFailure(user.id);
      throw new InvalidCredentialsException();
    }

    await this.attempts.clear(user.id);
    // An account the nightly purge has started erasing can no longer be brought back.
    if (!user.isActive && user.purgeStartedAt) throw new InvalidCredentialsException();
    // Only a pending self-deletion is cancelled by signing in. A suspended account, or one switched off
    // without a deletion request, stays off (#310).
    if (isSwitchedOff(user)) throw new AccountSuspendedException();
    let updated;
    try {
      updated = await this.prisma.user.update({
        // The conditions are part of the write: a purge claiming the account, or a suspension, landing
        // between the read above and this update makes it match nothing instead of reactivating it.
        where: {
          id: user.id,
          suspendedAt: null,
          ...(user.isActive ? {} : { purgeStartedAt: null }),
        },
        data: {
          lastLoginAt: new Date(),
          // Per DATA_LIFECYCLE.md §4: logging in again during the 30-day deletion grace
          // period cancels the pending deletion and reactivates the account.
          ...(user.isActive ? {} : { isActive: true, deletionRequestedAt: null }),
        },
      });
    } catch (err) {
      if (isRecordNotFound(err)) throw new InvalidCredentialsException();
      throw err;
    }

    const pair = await this.tokens.issueTokenPair({ id: updated.id, role: updated.role as Role });
    return { user: this.toPublicUser(updated), ...pair };
  }

  /**
   * Wraps `prisma.user.create` to close the TOCTOU race in `register`: two concurrent
   * registrations for the same email can both pass the `findUnique` pre-check and race
   * here, with the loser hitting Prisma's unique-constraint violation (P2002) instead of
   * the intended domain exception.
   */
  private async createUser(input: RegisterInput, passwordHash: string) {
    try {
      return await this.prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new EmailAlreadyRegisteredException();
      }
      throw err;
    }
  }

  private toPublicUser(user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    isVerified: boolean;
  }): PublicUser {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role as Role,
      isVerified: user.isVerified,
    };
  }
}
