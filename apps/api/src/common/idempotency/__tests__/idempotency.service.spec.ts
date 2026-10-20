import { beforeEach, describe, expect, it } from 'vitest';
import type { CacheService } from '../../../infrastructure/cache/cache.service';
import {
  IdempotencyConflictException,
  IdempotencyInProgressException,
} from '../idempotency.exceptions';
import {
  IDEMPOTENCY_DONE_TTL_S,
  IDEMPOTENCY_IN_PROGRESS_TTL_S,
  IdempotencyService,
  idempotencyRedisKey,
} from '../idempotency.service';
import { FakeRedis } from './fake-redis';

describe('IdempotencyService', () => {
  let redis: FakeRedis;
  let service: IdempotencyService;
  const key = idempotencyRedisKey('usr_1', 'key-aaaaaaaa');

  beforeEach(() => {
    redis = new FakeRedis();
    service = new IdempotencyService({ client: redis } as unknown as CacheService);
  });

  it('namespaces the redis key by user', () => {
    expect(key).toBe('idem:usr_1:key-aaaaaaaa');
  });

  it('lets the first request proceed and leaves a short-lived in-progress marker', async () => {
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'proceed',
    });
    expect(redis.store.get(key)?.ttl).toBe(IDEMPOTENCY_IN_PROGRESS_TTL_S);
    expect(IDEMPOTENCY_IN_PROGRESS_TTL_S).toBe(120);
  });

  it('tells a same-request retry that the first one is still running', async () => {
    await service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).rejects.toBeInstanceOf(
      IdempotencyInProgressException,
    );
  });

  it('replays the stored body once the first request finished, keeping it for 24 h', async () => {
    await service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
    await service.complete('usr_1', 'key-aaaaaaaa', 'fp1', { id: 'g1' });
    expect(redis.store.get(key)?.ttl).toBe(IDEMPOTENCY_DONE_TTL_S);
    expect(IDEMPOTENCY_DONE_TTL_S).toBe(86_400);
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'replay',
      body: { id: 'g1' },
    });
  });

  it('replays an empty result as null', async () => {
    await service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
    await service.complete('usr_1', 'key-aaaaaaaa', 'fp1', undefined);
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'replay',
      body: null,
    });
  });

  it('refuses a different request on the same key, running or finished', async () => {
    await service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp2')).rejects.toBeInstanceOf(
      IdempotencyConflictException,
    );
    await service.complete('usr_1', 'key-aaaaaaaa', 'fp1', { id: 'g1' });
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp2')).rejects.toBeInstanceOf(
      IdempotencyConflictException,
    );
  });

  it('frees the key when the first attempt is abandoned', async () => {
    await service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
    await service.abandon('usr_1', 'key-aaaaaaaa');
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp2')).resolves.toEqual({
      kind: 'proceed',
    });
  });

  it('keeps users apart: the same key from another user proceeds', async () => {
    await service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
    await service.complete('usr_1', 'key-aaaaaaaa', 'fp1', { id: 'g1' });
    await expect(service.begin('usr_2', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'proceed',
    });
  });

  it('claims again when the marker expired between the failed claim and the read', async () => {
    await service.begin('usr_1', 'key-aaaaaaaa', 'fp1');
    redis.afterFailedClaim = (): void => void redis.store.delete(key);
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'proceed',
    });
  });

  it('treats an unreadable stored value as absent and takes the key over', async () => {
    redis.store.set(key, { value: '{not json', ttl: 5 });
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).resolves.toEqual({
      kind: 'proceed',
    });
  });

  it('propagates a redis failure from begin so the caller can fail open', async () => {
    redis.failWith = new Error('redis down');
    await expect(service.begin('usr_1', 'key-aaaaaaaa', 'fp1')).rejects.toThrow('redis down');
  });

  it('never throws from complete or abandon when redis is down', async () => {
    redis.failWith = new Error('redis down');
    await expect(service.complete('usr_1', 'k', 'fp1', {})).resolves.toBeUndefined();
    await expect(service.abandon('usr_1', 'k')).resolves.toBeUndefined();
  });
});
