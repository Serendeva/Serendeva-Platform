import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CacheService } from '../../../infrastructure/cache/cache.service';
import {
  IdempotencyConflictException,
  IdempotencyInProgressException,
} from '../idempotency.exceptions';
import {
  IDEMPOTENCY_DONE_TTL_S,
  IDEMPOTENCY_IN_PROGRESS_TTL_S,
  IDEMPOTENCY_REDIS_TIMEOUT_MS,
  IdempotencyService,
  idempotencyRedisKey,
} from '../idempotency.service';
import { FakeRedis } from './fake-redis';

describe('IdempotencyService', () => {
  let redis: FakeRedis;
  let service: IdempotencyService;
  const key = idempotencyRedisKey('usr_1', 'key-aaaaaaaa');

  /** Claims the key and returns the caller's token (fails the test if the claim is refused). */
  async function claim(userId = 'usr_1', fingerprint = 'fp1'): Promise<string> {
    const begun = await service.begin(userId, 'key-aaaaaaaa', fingerprint);
    if (begun.kind !== 'proceed') throw new Error('expected to win the key');
    return begun.token;
  }

  beforeEach(() => {
    redis = new FakeRedis();
    service = new IdempotencyService({ client: redis } as unknown as CacheService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('namespaces the redis key by user', () => {
    expect(key).toBe('idem:usr_1:key-aaaaaaaa');
  });

  it('lets the first request proceed and leaves a short-lived in-progress marker', async () => {
    const token = await claim();
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    expect(redis.store.get(key)?.ttl).toBe(IDEMPOTENCY_IN_PROGRESS_TTL_S);
    expect(IDEMPOTENCY_IN_PROGRESS_TTL_S).toBe(120);
  });

  it('gives every claim its own token', async () => {
    const first = await claim('usr_1');
    const second = await claim('usr_2');
    expect(first).not.toBe(second);
  });

  it('tells a same-request retry that the first one is still running', async () => {
    await claim();
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).rejects.toBeInstanceOf(
      IdempotencyInProgressException,
    );
  });

  it('replays the stored body once the first request finished, keeping it for 24 h', async () => {
    const token = await claim();
    await service.complete('usr_1', 'key-aaaaaaaa', token, 'fp1', { id: 'g1' });
    expect(redis.store.get(key)?.ttl).toBe(IDEMPOTENCY_DONE_TTL_S);
    expect(IDEMPOTENCY_DONE_TTL_S).toBe(86_400);
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'replay',
      body: { id: 'g1' },
    });
  });

  it('replays an empty result as null', async () => {
    const token = await claim();
    await service.complete('usr_1', 'key-aaaaaaaa', token, 'fp1', undefined);
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'replay',
      body: null,
    });
  });

  it('refuses a different request on the same key, running or finished', async () => {
    const token = await claim();
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp2')).rejects.toBeInstanceOf(
      IdempotencyConflictException,
    );
    await service.complete('usr_1', 'key-aaaaaaaa', token, 'fp1', { id: 'g1' });
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp2')).rejects.toBeInstanceOf(
      IdempotencyConflictException,
    );
  });

  it('frees the key when the first attempt is abandoned', async () => {
    const token = await claim();
    await service.abandon('usr_1', 'key-aaaaaaaa', token);
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp2')).resolves.toMatchObject({
      kind: 'proceed',
    });
  });

  it('keeps users apart: the same key from another user proceeds', async () => {
    const token = await claim();
    await service.complete('usr_1', 'key-aaaaaaaa', token, 'fp1', { id: 'g1' });
    await expect(service.begin('usr_2', 'key-aaaaaaaa', 'fp1')).resolves.toMatchObject({
      kind: 'proceed',
    });
  });

  it('claims again when the marker expired between the failed claim and the read', async () => {
    await claim();
    redis.afterFailedClaim = (): void => void redis.store.delete(key);
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toMatchObject({
      kind: 'proceed',
    });
  });

  it('treats an unreadable stored value as absent and takes the key over', async () => {
    redis.store.set(key, { value: '{not json', ttl: 5 });
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toMatchObject({
      kind: 'proceed',
    });
  });

  it('does not delete a marker another request claimed while it was cleaning up a corrupt value', async () => {
    redis.store.set(key, { value: '{not json', ttl: 5 });
    // Between our read of the corrupt value and our cleanup, another request cleans it and claims the key.
    redis.afterGet = (): void => {
      redis.store.set(key, {
        value: JSON.stringify({ state: 'in_progress', fingerprint: 'fp1', token: 'other' }),
        ttl: 120,
      });
    };
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).rejects.toBeInstanceOf(
      IdempotencyInProgressException,
    );
    expect(redis.store.get(key)?.value).toContain('"token":"other"');
  });

  describe('a slow first request whose marker expired and was taken over', () => {
    it('cannot overwrite the newer request’s stored response', async () => {
      const slow = await claim();
      redis.store.delete(key); // marker expired
      const fresh = await claim('usr_1', 'fp1');
      await service.complete('usr_1', 'key-aaaaaaaa', fresh, 'fp1', { id: 'second' });

      await service.complete('usr_1', 'key-aaaaaaaa', slow, 'fp1', { id: 'first' });

      await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
        kind: 'replay',
        body: { id: 'second' },
      });
    });

    it('cannot delete the newer request’s marker or response when it finally fails', async () => {
      const slow = await claim();
      redis.store.delete(key);
      const fresh = await claim('usr_1', 'fp1');

      await service.abandon('usr_1', 'key-aaaaaaaa', slow);
      await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).rejects.toBeInstanceOf(
        IdempotencyInProgressException,
      );

      await service.complete('usr_1', 'key-aaaaaaaa', fresh, 'fp1', { id: 'second' });
      await service.abandon('usr_1', 'key-aaaaaaaa', slow);
      await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
        kind: 'replay',
        body: { id: 'second' },
      });
    });

    it('still stores its response when the marker simply expired and nobody took over', async () => {
      const slow = await claim();
      redis.store.delete(key);
      await service.complete('usr_1', 'key-aaaaaaaa', slow, 'fp1', { id: 'first' });
      await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
        kind: 'replay',
        body: { id: 'first' },
      });
    });
  });

  describe('when redis is unhealthy', () => {
    it('fails open when the claim cannot be made: the request proceeds with a token', async () => {
      redis.failWith = new Error('redis down');
      await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toMatchObject({
        kind: 'proceed',
      });
    });

    it('fails open after the timeout when redis never answers the claim', async () => {
      vi.useFakeTimers();
      redis.hang = true;
      const outcome = service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
      await vi.advanceTimersByTimeAsync(IDEMPOTENCY_REDIS_TIMEOUT_MS + 1);
      await expect(outcome).resolves.toMatchObject({ kind: 'proceed' });
      expect(IDEMPOTENCY_REDIS_TIMEOUT_MS).toBeLessThanOrEqual(1000);
    });

    describe('a claim that timed out but reaches redis later', () => {
      const lateMarker = (token: string): string =>
        JSON.stringify({ state: 'in_progress', fingerprint: 'fp1', token });

      it('still ends as a replayable response, because complete runs behind it', async () => {
        vi.useFakeTimers();
        redis.hang = true;
        const outcome = service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
        await vi.advanceTimersByTimeAsync(IDEMPOTENCY_REDIS_TIMEOUT_MS + 1);
        const begun = await outcome;
        if (begun.kind !== 'proceed') throw new Error('expected to proceed');

        // The queued SET finally lands, then the request finishes.
        redis.hang = false;
        redis.store.set(key, { value: lateMarker(begun.token), ttl: 120 });
        await service.complete('usr_1', 'key-aaaaaaaa', begun.token, 'fp1', { id: 'g1' });

        await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
          kind: 'replay',
          body: { id: 'g1' },
        });
      });

      it('is released by abandon when the request fails', async () => {
        vi.useFakeTimers();
        redis.hang = true;
        const outcome = service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
        await vi.advanceTimersByTimeAsync(IDEMPOTENCY_REDIS_TIMEOUT_MS + 1);
        const begun = await outcome;
        if (begun.kind !== 'proceed') throw new Error('expected to proceed');

        redis.hang = false;
        redis.store.set(key, { value: lateMarker(begun.token), ttl: 120 });
        await service.abandon('usr_1', 'key-aaaaaaaa', begun.token);

        expect(redis.store.has(key)).toBe(false);
      });
    });

    it('never runs a second copy when the key is taken but the read fails', async () => {
      await claim();
      redis.failGetWith = new Error('read failed');
      await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).rejects.toBeInstanceOf(
        IdempotencyInProgressException,
      );
    });

    it('never runs a second copy when the key is taken but the read times out', async () => {
      await claim();
      vi.useFakeTimers();
      redis.hangGet = true;
      const outcome = service.begin('usr_1', 'key-aaaaaaaa', 'fp1').catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(IDEMPOTENCY_REDIS_TIMEOUT_MS + 1);
      await expect(outcome).resolves.toBeInstanceOf(IdempotencyInProgressException);
    });

    it('never throws from complete or abandon', async () => {
      redis.failWith = new Error('redis down');
      await expect(service.complete('usr_1', 'k', 't', 'fp1', {})).resolves.toBeUndefined();
      await expect(service.abandon('usr_1', 'k', 't')).resolves.toBeUndefined();
    });

    it('gives up on complete and abandon after the timeout without throwing', async () => {
      vi.useFakeTimers();
      redis.hang = true;
      const done = Promise.all([
        service.complete('usr_1', 'k', 't', 'fp1', {}),
        service.abandon('usr_1', 'k', 't'),
      ]);
      await vi.advanceTimersByTimeAsync(IDEMPOTENCY_REDIS_TIMEOUT_MS + 1);
      await expect(done).resolves.toEqual([undefined, undefined]);
    });

    it('does not throw from complete when the response cannot be serialised', async () => {
      const token = await claim();
      const circular: Record<string, unknown> = {};
      circular.self = circular;
      await expect(
        service.complete('usr_1', 'key-aaaaaaaa', token, 'fp1', circular),
      ).resolves.toBeUndefined();
    });
  });
});
