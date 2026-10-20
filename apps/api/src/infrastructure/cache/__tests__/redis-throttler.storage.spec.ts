import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RedisThrottlerStorage,
  THROTTLE_COOLDOWN_MS,
  THROTTLE_REDIS_TIMEOUT_MS,
  throttleRedisKey,
  type ThrottleRedis,
} from '../redis-throttler.storage';

interface FakeRedis extends ThrottleRedis {
  status: string;
  hit: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

describe('RedisThrottlerStorage', () => {
  let redis: FakeRedis;
  let storage: RedisThrottlerStorage;

  beforeEach(() => {
    redis = { status: 'ready', hit: vi.fn(), close: vi.fn() };
    storage = new RedisThrottlerStorage(redis);
  });

  afterEach(() => {
    storage.onApplicationShutdown();
    vi.useRealTimers();
  });

  it('namespaces keys under rl:http with a hash tag, per throttler', () => {
    expect(throttleRedisKey('abc123', 'default')).toEqual({
      counter: 'rl:http:{default:abc123}',
      block: 'rl:http:{default:abc123}:block',
    });
  });

  it('asks Redis atomically and maps the reply to a throttler record', async () => {
    redis.hit.mockResolvedValue([3, 41_200, 0, 0]);
    const record = await storage.increment('abc123', 60_000, 5, 60_000, 'default');

    expect(record).toEqual({
      totalHits: 3,
      timeToExpire: 42, // seconds, rounded up
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(redis.hit).toHaveBeenCalledWith(
      'rl:http:{default:abc123}',
      'rl:http:{default:abc123}:block',
      '60000',
      '5',
      '60000',
    );
  });

  it('reports a block with the time left on it', async () => {
    redis.hit.mockResolvedValue([6, 0, 1, 59_001]);
    await expect(storage.increment('k', 60_000, 5, 60_000, 'default')).resolves.toEqual({
      totalHits: 6,
      timeToExpire: 0,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
  });

  it('only ever sends whole, positive millisecond values (a fractional ttl would leave a key that never expires)', async () => {
    redis.hit.mockResolvedValue([1, 1000, 0, 0]);
    await storage.increment('k', 1500.4, 5.9, 0, 'default');
    expect(redis.hit).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      '1501',
      '5',
      '1',
    );
  });

  describe('when Redis is unhealthy it falls back to per-process limits instead of switching limits off', () => {
    const hitUntilBlocked = async (): Promise<boolean[]> => {
      const seen: boolean[] = [];
      for (let i = 0; i < 4; i++) {
        seen.push((await storage.increment('login', 60_000, 3, 60_000, 'default')).isBlocked);
      }
      return seen;
    };

    it('on a Redis error', async () => {
      redis.hit.mockRejectedValue(new Error('ECONNRESET'));
      expect(await hitUntilBlocked()).toEqual([false, false, false, true]);
    });

    it('on a reply of the wrong shape', async () => {
      redis.hit.mockResolvedValue('OK');
      expect(await hitUntilBlocked()).toEqual([false, false, false, true]);
    });

    it('after the deadline when Redis never answers', async () => {
      vi.useFakeTimers();
      redis.hit.mockReturnValue(new Promise(() => undefined));
      const outcome = storage.increment('login', 60_000, 3, 60_000, 'default');
      await vi.advanceTimersByTimeAsync(THROTTLE_REDIS_TIMEOUT_MS + 1);
      await expect(outcome).resolves.toMatchObject({ totalHits: 1, isBlocked: false });
    });

    it.each(['reconnecting', 'close', 'end'])(
      'without even calling Redis while the connection is %s',
      async (status) => {
        redis.status = status;
        expect(await hitUntilBlocked()).toEqual([false, false, false, true]);
        expect(redis.hit).not.toHaveBeenCalled();
      },
    );
  });

  describe('circuit breaker: a failing Redis is not asked again on every request', () => {
    it('skips Redis for the cooldown after a failure, so requests do not each wait for the deadline', async () => {
      vi.useFakeTimers();
      redis.hit.mockRejectedValue(new Error('down'));
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      expect(redis.hit).toHaveBeenCalledTimes(1);
    });

    it('tries Redis again after the cooldown and closes the breaker when it works', async () => {
      vi.useFakeTimers();
      redis.hit.mockRejectedValueOnce(new Error('down'));
      await storage.increment('k', 60_000, 3, 60_000, 'default');

      await vi.advanceTimersByTimeAsync(THROTTLE_COOLDOWN_MS + 1);
      redis.hit.mockResolvedValue([1, 60_000, 0, 0]);
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      expect(redis.hit).toHaveBeenCalledTimes(3);
    });

    it('re-opens the breaker when the retry fails too', async () => {
      vi.useFakeTimers();
      redis.hit.mockRejectedValue(new Error('down'));
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      await vi.advanceTimersByTimeAsync(THROTTLE_COOLDOWN_MS + 1);
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      expect(redis.hit).toHaveBeenCalledTimes(2);
    });

    it('lets only one request probe a recovering Redis at a time', async () => {
      vi.useFakeTimers();
      redis.hit.mockRejectedValueOnce(new Error('down'));
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      await vi.advanceTimersByTimeAsync(THROTTLE_COOLDOWN_MS + 1);

      redis.hit.mockReturnValue(new Promise(() => undefined)); // the probe hangs
      const probe = storage.increment('k', 60_000, 3, 60_000, 'default');
      const others = await Promise.all([
        storage.increment('k', 60_000, 3, 60_000, 'default'),
        storage.increment('k', 60_000, 3, 60_000, 'default'),
      ]);
      expect(others.every((r) => r.totalHits > 0)).toBe(true);
      expect(redis.hit).toHaveBeenCalledTimes(2); // the failed one + the single probe
      await vi.advanceTimersByTimeAsync(THROTTLE_REDIS_TIMEOUT_MS + 1);
      await probe;
    });
  });

  it.each(['wait', 'connecting', 'connect', 'ready'])(
    'still uses Redis while the connection is %s',
    async (status) => {
      redis.status = status;
      redis.hit.mockResolvedValue([1, 60_000, 0, 0]);
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      expect(redis.hit).toHaveBeenCalledTimes(1);
    },
  );

  it('closes its own connection on shutdown', () => {
    storage.onApplicationShutdown();
    expect(redis.close).toHaveBeenCalledTimes(1);
  });
});
