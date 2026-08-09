import { Injectable } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import type { AuthResponse, LoginInput, PublicUser, RegisterInput, Role } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { VerificationService } from './verification.service';
import {
  EmailAlreadyRegisteredException,
  InvalidCredentialsException,
} from '../exceptions/auth.exceptions';

const LOGIN_FAIL_KEY = (userId: string): string => `rl:login-fail:${userId}`;
const LOGIN_FAIL_TTL_SECONDS = 900; // 15 min sliding window for the failure counter itself
const BACKOFF_THRESHOLD = 5;

/**
 * Valid Argon2id hash (same cost params as PasswordService) with no corresponding real
 * password. Used to run a dummy verify on every login-rejection path that would otherwise
 * fast-fail without hashing (unknown email, and a Google-only account with no passwordHash)
 * so their latency is statistically indistinguishable from the wrong-password-on-real-account
 * path — otherwise a fast-fail is a timing oracle for account existence/type.
 */
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=4,t=3$Gq0Hak76d5Nf/8bYz3F+/g$A7qDY+/h68wt/8+EW5vsx5xEyXUGAEuWSxxuchXHYZM';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly cache: CacheService,
    private readonly verification: VerificationService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new EmailAlreadyRegisteredException();

    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.createUser(input, passwordHash);

    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    await this.verification.requestEmailVerification(user.id, user.email);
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

    await this.enforceBackoff(user.id);

    const valid = await this.passwords.verify(user.passwordHash, input.password);
    if (!valid) {
      await this.recordLoginFailure(user.id);
      throw new InvalidCredentialsException();
    }

    await this.cache.client.del(LOGIN_FAIL_KEY(user.id));
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        // Per DATA_LIFECYCLE.md §4: logging in again during the 30-day deletion grace
        // period cancels the pending deletion and reactivates the account.
        ...(user.isActive ? {} : { isActive: true, deletionRequestedAt: null }),
      },
    });

    const pair = await this.tokens.issueTokenPair({ id: updated.id, role: updated.role as Role });
    return { user: this.toPublicUser(updated), ...pair };
  }

  private async enforceBackoff(userId: string): Promise<void> {
    const raw = await this.cache.client.get(LOGIN_FAIL_KEY(userId));
    const failures = raw ? Number(raw) : 0;
    if (failures < BACKOFF_THRESHOLD) return;

    // 2^n second delay after the threshold; reuse the counter's own TTL as a proxy for
    // "time since the last failure" (the key's remaining TTL tells us elapsed time).
    const delaySeconds = 2 ** (failures - BACKOFF_THRESHOLD + 1);
    const ttl = await this.cache.client.ttl(LOGIN_FAIL_KEY(userId));
    const elapsed = LOGIN_FAIL_TTL_SECONDS - Math.max(ttl, 0);
    if (elapsed < delaySeconds) throw new InvalidCredentialsException();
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

  private async recordLoginFailure(userId: string): Promise<void> {
    const key = LOGIN_FAIL_KEY(userId);
    await this.cache.client.incr(key);
    await this.cache.client.expire(key, LOGIN_FAIL_TTL_SECONDS);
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
