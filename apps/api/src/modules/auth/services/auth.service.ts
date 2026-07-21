import { Injectable } from '@nestjs/common';
import type { LoginInput, PublicUser, RegisterInput, Role } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { PasswordService } from './password.service';
import { TokenService, type TokenPair } from './token.service';
import {
  EmailAlreadyRegisteredException,
  InvalidCredentialsException,
} from '../exceptions/auth.exceptions';

export interface AuthResult {
  readonly user: PublicUser;
  readonly accessToken: string;
  readonly refreshToken: string;
}

const LOGIN_FAIL_KEY = (userId: string): string => `rl:login-fail:${userId}`;
const LOGIN_FAIL_TTL_SECONDS = 900; // 15 min sliding window for the failure counter itself
const BACKOFF_THRESHOLD = 5;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly cache: CacheService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new EmailAlreadyRegisteredException();

    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
      },
    });

    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    return { user: this.toPublicUser(user), ...pair };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user) throw new InvalidCredentialsException();

    await this.enforceBackoff(user.id);

    const valid = await this.passwords.verify(user.passwordHash, input.password);
    if (!valid) {
      await this.recordLoginFailure(user.id);
      throw new InvalidCredentialsException();
    }

    await this.cache.client.del(LOGIN_FAIL_KEY(user.id));
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    return { user: this.toPublicUser(user), ...pair };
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
