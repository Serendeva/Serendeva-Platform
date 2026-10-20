import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ThrottlerStorageService, type ThrottlerStorage } from '@nestjs/throttler';
import type { CacheService } from './cache.service';
import { withTimeout } from './with-timeout';

/** What the throttler guard reads back (the package does not export this type from its index). */
interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/** A rate-limit check sits on every request, so Redis gets a short deadline. */
export const THROTTLE_REDIS_TIMEOUT_MS = 300;

/** Warn about a struggling Redis at most this often (every request would otherwise log). */
const WARN_EVERY_MS = 60_000;

/** ioredis connection states in which a command would only queue up (no answer soon). */
const UNUSABLE_STATES: ReadonlySet<string> = new Set(['reconnecting', 'close', 'end']);

/**
 * Counts one hit and decides, atomically. `KEYS[1]` holds the hits of the current window (expires after
 * `ARGV[1]` ms); once a caller goes over `ARGV[2]` hits, its counter is dropped and a separate block key
 * lives for `ARGV[3]` ms, during which every call is answered "blocked" without counting. After the
 * block ends the caller starts again from zero. Returns { hits, windowMsLeft, blocked, blockMsLeft }.
 */
export const THROTTLE_SCRIPT = `
local blockKey = KEYS[1] .. ':block'
local blockMs = redis.call('PTTL', blockKey)
if blockMs > 0 then
  return { tonumber(ARGV[2]) + 1, 0, 1, blockMs }
end
local hits = redis.call('INCR', KEYS[1])
local windowMs = redis.call('PTTL', KEYS[1])
if hits == 1 or windowMs < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  windowMs = tonumber(ARGV[1])
end
if hits > tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
  redis.call('SET', blockKey, '1', 'PX', ARGV[3])
  return { hits, 0, 1, tonumber(ARGV[3]) }
end
return { hits, windowMs, 0, 0 }`;

/** `{...}` is a Redis hash tag: the counter and its block key always live in the same slot. */
export const throttleRedisKey = (key: string, throttlerName: string): string =>
  `rl:http:{${throttlerName}:${key}}`;

const seconds = (ms: number): number => Math.max(0, Math.ceil(ms / 1000));

function toRecord(reply: unknown): ThrottlerStorageRecord {
  if (!Array.isArray(reply) || reply.length !== 4 || !reply.every((n) => typeof n === 'number')) {
    throw new Error('Unexpected reply from the throttle script');
  }
  const [hits, windowMs, blocked, blockMs] = reply as [number, number, number, number];
  return {
    totalHits: hits,
    timeToExpire: seconds(windowMs),
    isBlocked: blocked === 1,
    timeToBlockExpire: seconds(blockMs),
  };
}

/**
 * Rate-limit counters in Redis, so every API instance enforces the same limit (the stock storage keeps
 * them in process memory, which multiplies each limit by the number of instances). When Redis is
 * unhealthy it falls back to the stock in-memory counters rather than switching limits off: limits then
 * apply per instance, which is weaker but still stops a login brute force.
 */
export class RedisThrottlerStorage implements ThrottlerStorage, OnApplicationShutdown {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly fallback = new ThrottlerStorageService();
  private lastWarnAt = 0;

  constructor(private readonly cache: CacheService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    if (UNUSABLE_STATES.has(this.cache.client.status)) {
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }
    try {
      const reply = await withTimeout(
        this.cache.client.eval(
          THROTTLE_SCRIPT,
          1,
          throttleRedisKey(key, throttlerName),
          String(ttl),
          String(limit),
          String(Math.max(1, blockDuration)),
        ),
        THROTTLE_REDIS_TIMEOUT_MS,
        'Redis',
      );
      return toRecord(reply);
    } catch (err) {
      this.warnOnce(err);
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }
  }

  onApplicationShutdown(): void {
    this.fallback.onApplicationShutdown();
  }

  private warnOnce(err: unknown): void {
    const now = Date.now();
    if (now - this.lastWarnAt < WARN_EVERY_MS) return;
    this.lastWarnAt = now;
    this.logger.warn(
      `Redis rate limiting unavailable, using per-instance limits: ${err instanceof Error ? err.message : 'unknown error'}`,
    );
  }
}
