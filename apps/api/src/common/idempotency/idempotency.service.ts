import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../infrastructure/cache/cache.service';
import {
  IdempotencyConflictException,
  IdempotencyInProgressException,
} from './idempotency.exceptions';

/** Longer than the 30 s request timeout, short enough that a crashed process frees the key soon. */
export const IDEMPOTENCY_IN_PROGRESS_TTL_S = 120;
/** How long a finished response stays replayable (API_DESIGN.md §1). */
export const IDEMPOTENCY_DONE_TTL_S = 86_400;

export const idempotencyRedisKey = (userId: string, key: string): string => `idem:${userId}:${key}`;

export type BeginResult =
  { readonly kind: 'proceed' } | { readonly kind: 'replay'; readonly body: unknown };

type Stored =
  | { readonly state: 'in_progress'; readonly fingerprint: string }
  | { readonly state: 'done'; readonly fingerprint: string; readonly body: unknown };

function parseStored(raw: string): Stored | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { state, fingerprint } = value as { state?: unknown; fingerprint?: unknown };
    if (typeof fingerprint !== 'string') return null;
    if (state === 'in_progress') return { state, fingerprint };
    if (state === 'done') return { state, fingerprint, body: (value as { body?: unknown }).body };
    return null;
  } catch {
    return null;
  }
}

/**
 * Remembers what happened to a client-supplied `Idempotency-Key` in Redis, so a retried request is
 * answered with the first result instead of running twice. One record per user + key: first an
 * `in_progress` marker (claimed atomically with SET NX), then the `done` response.
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(private readonly cache: CacheService) {}

  /** Claims the key, or says what the earlier request with this key left behind. */
  async begin(userId: string, key: string, fingerprint: string): Promise<BeginResult> {
    const redisKey = idempotencyRedisKey(userId, key);
    const marker = JSON.stringify({ state: 'in_progress', fingerprint } satisfies Stored);
    // Twice: the earlier record can expire (or be unreadable and removed) between the failed claim
    // and the read below, in which case the second claim wins.
    for (let attempt = 0; attempt < 2; attempt++) {
      const claimed = await this.cache.client.set(
        redisKey,
        marker,
        'EX',
        IDEMPOTENCY_IN_PROGRESS_TTL_S,
        'NX',
      );
      if (claimed === 'OK') return { kind: 'proceed' };

      const raw = await this.cache.client.get(redisKey);
      if (raw === null) continue;
      const stored = parseStored(raw);
      if (!stored) {
        await this.cache.client.del(redisKey);
        continue;
      }
      if (stored.fingerprint !== fingerprint) throw new IdempotencyConflictException();
      if (stored.state === 'done') return { kind: 'replay', body: stored.body };
      throw new IdempotencyInProgressException();
    }
    throw new IdempotencyInProgressException();
  }

  /** Stores the successful response for replay. A Redis failure only costs the replay, never the response. */
  async complete(userId: string, key: string, fingerprint: string, body: unknown): Promise<void> {
    const value = JSON.stringify({
      state: 'done',
      fingerprint,
      body: body ?? null,
    } satisfies Stored);
    try {
      await this.cache.client.set(
        idempotencyRedisKey(userId, key),
        value,
        'EX',
        IDEMPOTENCY_DONE_TTL_S,
      );
    } catch (err) {
      this.logger.warn(`Could not store idempotent response: ${describe(err)}`);
    }
  }

  /** Releases the key after a failed attempt so the client can retry it. */
  async abandon(userId: string, key: string): Promise<void> {
    try {
      await this.cache.client.del(idempotencyRedisKey(userId, key));
    } catch (err) {
      this.logger.warn(`Could not release idempotency key: ${describe(err)}`);
    }
  }
}

const describe = (err: unknown): string => (err instanceof Error ? err.message : 'unknown error');
