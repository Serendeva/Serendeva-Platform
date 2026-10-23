import { Injectable } from '@nestjs/common';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { InvalidCredentialsException } from '../exceptions/auth.exceptions';

const LOGIN_FAIL_KEY = (userId: string): string => `rl:login-fail:${userId}`;
const LOGIN_FAIL_TTL_SECONDS = 900; // 15 min sliding window for the failure counter itself
const BACKOFF_THRESHOLD = 5;

/**
 * Counts failed password checks per account and makes further attempts wait (2^n seconds after the
 * fifth). Shared by login and by every action that asks for the password again (account deletion,
 * password change), so a stolen access token cannot be used to guess the password without the same
 * slowdown.
 */
@Injectable()
export class LoginAttemptService {
  constructor(private readonly cache: CacheService) {}

  /** Throws while the account is still inside its backoff delay. */
  async enforceBackoff(userId: string): Promise<void> {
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

  async recordFailure(userId: string): Promise<void> {
    const key = LOGIN_FAIL_KEY(userId);
    await this.cache.client.incr(key);
    await this.cache.client.expire(key, LOGIN_FAIL_TTL_SECONDS);
  }

  async clear(userId: string): Promise<void> {
    await this.cache.client.del(LOGIN_FAIL_KEY(userId));
  }
}
