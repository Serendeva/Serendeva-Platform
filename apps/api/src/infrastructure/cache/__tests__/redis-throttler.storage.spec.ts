import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CacheService } from '../cache.service';
import {
  RedisThrottlerStorage,
  THROTTLE_REDIS_TIMEOUT_MS,
  throttleRedisKey,
} from '../redis-throttler.storage';

interface FakeClient {
  status: string;
  eval: ReturnType<typeof vi.fn>;
}

describe('RedisThrottlerStorage', () => {
  let client: FakeClient;
  let storage: RedisThrottlerStorage;
  const cache = (): CacheService => ({ client }) as unknown as CacheService;

  beforeEach(() => {
    client = { status: 'ready', eval: vi.fn() };
    storage = new RedisThrottlerStorage(cache());
  });

  afterEach(() => {
    storage.onApplicationShutdown();
    vi.useRealTimers();
  });

  it('namespaces keys under rl:http with a hash tag, per throttler', () => {
    expect(throttleRedisKey('abc123', 'default')).toBe('rl:http:{default:abc123}');
  });

  it('asks Redis atomically and maps the reply to a throttler record', async () => {
    client.eval.mockResolvedValue([3, 41_200, 0, 0]);
    const record = await storage.increment('abc123', 60_000, 5, 60_000, 'default');

    expect(record).toEqual({
      totalHits: 3,
      timeToExpire: 42, // seconds, rounded up
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    const args = client.eval.mock.calls[0] as unknown[];
    expect(args.slice(1)).toEqual([1, 'rl:http:{default:abc123}', '60000', '5', '60000']);
  });

  it('reports a block with the time left on it', async () => {
    client.eval.mockResolvedValue([6, 0, 1, 59_001]);
    await expect(storage.increment('k', 60_000, 5, 60_000, 'default')).resolves.toEqual({
      totalHits: 6,
      timeToExpire: 0,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
  });

  it('never sends a zero block duration to Redis', async () => {
    client.eval.mockResolvedValue([1, 1000, 0, 0]);
    await storage.increment('k', 1000, 5, 0, 'default');
    expect((client.eval.mock.calls[0] as unknown[])[5]).toBe('1');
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
      client.eval.mockRejectedValue(new Error('ECONNRESET'));
      expect(await hitUntilBlocked()).toEqual([false, false, false, true]);
    });

    it('on a reply of the wrong shape', async () => {
      client.eval.mockResolvedValue('OK');
      expect(await hitUntilBlocked()).toEqual([false, false, false, true]);
    });

    it('after the timeout when Redis never answers', async () => {
      vi.useFakeTimers();
      client.eval.mockReturnValue(new Promise(() => undefined));
      const outcome = storage.increment('login', 60_000, 3, 60_000, 'default');
      await vi.advanceTimersByTimeAsync(THROTTLE_REDIS_TIMEOUT_MS + 1);
      await expect(outcome).resolves.toMatchObject({ totalHits: 1, isBlocked: false });
      expect(THROTTLE_REDIS_TIMEOUT_MS).toBeLessThanOrEqual(500);
    });

    it.each(['reconnecting', 'close', 'end'])(
      'without even calling Redis while the connection is %s',
      async (status) => {
        client.status = status;
        expect(await hitUntilBlocked()).toEqual([false, false, false, true]);
        expect(client.eval).not.toHaveBeenCalled();
      },
    );

    it('and goes back to Redis once it is healthy again', async () => {
      client.status = 'reconnecting';
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      client.status = 'ready';
      client.eval.mockResolvedValue([1, 60_000, 0, 0]);
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      expect(client.eval).toHaveBeenCalledTimes(1);
    });
  });

  it.each(['wait', 'connecting', 'connect', 'ready'])(
    'still uses Redis while the connection is %s (lazyConnect connects on the first command)',
    async (status) => {
      client.status = status;
      client.eval.mockResolvedValue([1, 60_000, 0, 0]);
      await storage.increment('k', 60_000, 3, 60_000, 'default');
      expect(client.eval).toHaveBeenCalledTimes(1);
    },
  );
});
