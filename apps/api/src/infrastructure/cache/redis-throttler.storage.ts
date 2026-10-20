import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ThrottlerStorageService, type ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';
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

/** After a failure Redis is left alone this long, so a stalled Redis does not tax every request. */
export const THROTTLE_COOLDOWN_MS = 5_000;

/** Warn about a struggling Redis at most this often (every request would otherwise log). */
const WARN_EVERY_MS = 60_000;

/** ioredis connection states in which a command cannot be answered soon. */
const UNUSABLE_STATES: ReadonlySet<string> = new Set(['reconnecting', 'close', 'end']);

/**
 * Counts one hit and decides, atomically. `KEYS[1]` holds the hits of the current window (expires after
 * `ARGV[1]` ms); once a caller goes over `ARGV[2]` hits, its counter is dropped and `KEYS[2]` (the block
 * key) lives for `ARGV[3]` ms, during which every call is answered "blocked" without counting. After the
 * block ends the caller starts again from zero. Returns { hits, windowMsLeft, blocked, blockMsLeft }.
 *
 * This is a fixed window, not the sliding one of the stock in-memory storage: a caller who spends the
 * whole limit just before a window ends and again just after it can get up to 2x the limit through in a
 * short burst. Accepted: a sliding log would keep a sorted set per client in Redis.
 */
export const THROTTLE_SCRIPT = `
local blockMs = redis.call('PTTL', KEYS[2])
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
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return { hits, 0, 1, tonumber(ARGV[3]) }
end
return { hits, windowMs, 0, 0 }`;

/** The slice of a Redis connection the storage needs (a seam for tests). */
export interface ThrottleRedis {
  readonly status: string;
  /** Runs `THROTTLE_SCRIPT` on the counter and block keys. */
  hit(
    counterKey: string,
    blockKey: string,
    windowMs: string,
    limit: string,
    blockMs: string,
  ): Promise<unknown>;
  /** Closes the connection. */
  close(): void;
}

/**
 * A connection used only for rate limiting. Unlike the shared cache connection it has no offline queue:
 * while Redis is unreachable a command fails at once instead of waiting in memory and then running
 * minutes later, when it would block people for requests the fallback already counted.
 */
export function createThrottleRedis(url: string): ThrottleRedis {
  const redis = new Redis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 0 }) as Redis & {
    throttleHit(...args: string[]): Promise<unknown>;
  };
  // Sends the script's hash (EVALSHA) and falls back to the full text only when Redis does not know it.
  redis.defineCommand('throttleHit', { numberOfKeys: 2, lua: THROTTLE_SCRIPT });
  // Outages are reported once a minute by the storage; ioredis would otherwise log every attempt.
  redis.on('error', () => undefined);
  return {
    get status(): string {
      return redis.status;
    },
    hit: (counterKey, blockKey, windowMs, limit, blockMs) =>
      redis.throttleHit(counterKey, blockKey, windowMs, limit, blockMs),
    close: () => redis.disconnect(),
  };
}

/** `{...}` is a Redis hash tag: the counter and its block key always live in the same slot. */
export const throttleRedisKey = (
  key: string,
  throttlerName: string,
): { counter: string; block: string } => {
  const counter = `rl:http:{${throttlerName}:${key}}`;
  return { counter, block: `${counter}:block` };
};

const seconds = (ms: number): number => Math.max(0, Math.ceil(ms / 1000));
const wholeMs = (n: number): string => String(Math.max(1, Math.ceil(n)));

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
 * apply per instance, which is weaker but still stops a login brute force. A circuit breaker keeps a
 * stalled Redis from adding its deadline to every request: after a failure Redis is skipped for a
 * cooldown, then a single request probes it.
 */
export class RedisThrottlerStorage implements ThrottlerStorage, OnApplicationShutdown {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly fallback = new ThrottlerStorageService();
  private lastWarnAt = 0;
  private tripped = false;
  private openUntil = 0;
  private probing = false;

  constructor(private readonly redis: ThrottleRedis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const useFallback = (): Promise<ThrottlerStorageRecord> =>
      this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    if (UNUSABLE_STATES.has(this.redis.status)) return useFallback();
    if (this.tripped) {
      if (Date.now() < this.openUntil || this.probing) return useFallback();
      this.probing = true;
    }

    const keys = throttleRedisKey(key, throttlerName);
    try {
      const reply = await withTimeout(
        // Whole numbers only: INCR succeeds before PEXPIRE would reject a fraction, which would leave
        // a counter that never expires.
        this.redis.hit(
          keys.counter,
          keys.block,
          wholeMs(ttl),
          String(Math.floor(limit)),
          wholeMs(blockDuration),
        ),
        THROTTLE_REDIS_TIMEOUT_MS,
        'Redis',
      );
      const record = toRecord(reply);
      this.tripped = false;
      this.probing = false;
      return record;
    } catch (err) {
      this.tripped = true;
      this.probing = false;
      this.openUntil = Date.now() + THROTTLE_COOLDOWN_MS;
      this.warnOnce(err);
      return useFallback();
    }
  }

  onApplicationShutdown(): void {
    this.fallback.onApplicationShutdown();
    this.redis.close();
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
