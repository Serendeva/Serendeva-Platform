import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../infrastructure/cache/cache.service';
import {
  IdempotencyConflictException,
  IdempotencyInProgressException,
} from './idempotency.exceptions';

/**
 * How long an unfinished attempt blocks its key: long enough for a normal request (uploads, queueing),
 * short enough that a crashed process frees the key soon. A request that outlives it can be overtaken
 * by a retry; the per-request token below keeps the two from clobbering each other's record.
 */
export const IDEMPOTENCY_IN_PROGRESS_TTL_S = 120;
/** How long a finished response stays replayable (API_DESIGN.md §1). */
export const IDEMPOTENCY_DONE_TTL_S = 86_400;

/**
 * ioredis (as configured in CacheService) queues commands forever while Redis is unreachable. Every
 * idempotency call is raced against this so an outage fails open instead of hanging the request.
 */
export const IDEMPOTENCY_REDIS_TIMEOUT_MS = 500;

/**
 * What a client is told to wait before retrying while the first request is still running. Not 1 s:
 * every retry also spends the route's rate-limit budget (5/min on avatar), so a client obeying a
 * 1 s hint would hit 429 before the first request finished.
 */
export const IDEMPOTENCY_RETRY_AFTER_S = 5;

/** Stores `ARGV[2]` for `ARGV[3]` seconds unless another request's record now holds the key. */
export const COMPLETE_IF_OWNER_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current == false or string.find(current, ARGV[1], 1, true) then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
end
return 0`;

/** Deletes the key only while it still holds this request's own in-progress marker. */
export const RELEASE_IF_OWNER_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current ~= false and string.find(current, ARGV[1], 1, true) then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0`;

/** Deletes the key only while it still holds exactly `ARGV[1]` (cleanup of an unreadable value). */
export const DELETE_IF_EQUALS_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0`;

export const idempotencyRedisKey = (userId: string, key: string): string => `idem:${userId}:${key}`;

export type BeginResult =
  /** `token` identifies this request's claim; `complete` / `abandon` only act on a record still carrying it. */
  | { readonly kind: 'proceed'; readonly token: string }
  | { readonly kind: 'replay'; readonly body: unknown };

type Stored =
  | { readonly state: 'in_progress'; readonly fingerprint: string; readonly token?: string }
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

/** Rejects if `work` has not settled within the Redis timeout (the call itself may still finish later). */
function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Redis did not answer within ${IDEMPOTENCY_REDIS_TIMEOUT_MS} ms`)),
      IDEMPOTENCY_REDIS_TIMEOUT_MS,
    );
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Remembers what happened to a client-supplied `Idempotency-Key` in Redis, so a retried request is
 * answered with the first result instead of running twice. One record per user + key: first an
 * `in_progress` marker (claimed atomically with SET NX) carrying the claiming request's random token,
 * then the `done` response. `complete` and `abandon` only touch a record that is still theirs, so a
 * slow request whose marker expired cannot overwrite or delete the retry that took over.
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(private readonly cache: CacheService) {}

  /**
   * Claims the key, or says what the earlier request with this key left behind. Only throws the two
   * idempotency exceptions; a Redis that cannot be reached for the claim itself means "proceed
   * without protection" (a rare duplicate beats refusing every write).
   */
  async begin(userId: string, key: string, fingerprint: string): Promise<BeginResult> {
    const redisKey = idempotencyRedisKey(userId, key);
    const token = randomUUID();
    const marker = JSON.stringify({ state: 'in_progress', fingerprint, token } satisfies Stored);
    // Twice: the earlier record can expire (or be unreadable and removed) between the failed claim
    // and the read below, in which case the second claim wins.
    for (let attempt = 0; attempt < 2; attempt++) {
      let claimed: unknown;
      try {
        claimed = await withTimeout(
          this.cache.client.set(redisKey, marker, 'EX', IDEMPOTENCY_IN_PROGRESS_TTL_S, 'NX'),
        );
      } catch (err) {
        // Redis did not confirm. The command may still land later (ioredis queues it), so the request
        // keeps its token: its `complete` / `abandon` run behind the claim on the same connection and
        // turn the marker into the response or remove it, instead of leaving an orphan that blocks
        // retries for 120 s and then lets a duplicate through.
        this.logger.warn(`Idempotency store unavailable, continuing without it: ${describe(err)}`);
        return { kind: 'proceed', token };
      }
      if (claimed === 'OK') return { kind: 'proceed', token };

      // Redis answered "taken": from here a problem must never turn into running a second copy.
      const stored = await this.readTaken(redisKey);
      if (stored === null) continue;
      if (stored.fingerprint !== fingerprint) throw new IdempotencyConflictException();
      if (stored.state === 'done') return { kind: 'replay', body: stored.body };
      throw new IdempotencyInProgressException();
    }
    throw new IdempotencyInProgressException();
  }

  /** Reads the record that blocked a claim; `null` when it vanished or was unreadable and removed. */
  private async readTaken(redisKey: string): Promise<Stored | null> {
    try {
      const raw = await withTimeout(this.cache.client.get(redisKey));
      if (raw === null) return null;
      const stored = parseStored(raw);
      if (stored) return stored;
      // Only remove the value we actually read: another request may have cleaned it and claimed
      // the key in the meantime, and its fresh marker must survive.
      await withTimeout(this.runScript(DELETE_IF_EQUALS_SCRIPT, redisKey, raw));
      return null;
    } catch (err) {
      this.logger.warn(
        `Idempotency record could not be read, asking the client to retry: ${describe(err)}`,
      );
      throw new IdempotencyInProgressException();
    }
  }

  /** Stores the successful response for replay. A Redis failure only costs the replay, never the response. */
  async complete(
    userId: string,
    key: string,
    token: string,
    fingerprint: string,
    body: unknown,
  ): Promise<void> {
    try {
      const value = JSON.stringify({
        state: 'done',
        fingerprint,
        body: body ?? null,
      } satisfies Stored);
      await withTimeout(
        this.runScript(
          COMPLETE_IF_OWNER_SCRIPT,
          idempotencyRedisKey(userId, key),
          ownerNeedle(token),
          value,
          String(IDEMPOTENCY_DONE_TTL_S),
        ),
      );
    } catch (err) {
      this.logger.warn(`Could not store idempotent response: ${describe(err)}`);
    }
  }

  /** Releases the key after a failed attempt so the client can retry it (only if still this request's). */
  async abandon(userId: string, key: string, token: string): Promise<void> {
    try {
      await withTimeout(
        this.runScript(
          RELEASE_IF_OWNER_SCRIPT,
          idempotencyRedisKey(userId, key),
          ownerNeedle(token),
        ),
      );
    } catch (err) {
      this.logger.warn(`Could not release idempotency key: ${describe(err)}`);
    }
  }

  private runScript(script: string, redisKey: string, ...args: string[]): Promise<unknown> {
    return this.cache.client.eval(script, 1, redisKey, ...args);
  }
}

/** The substring that identifies a record as belonging to one request (the Lua scripts search for it). */
const ownerNeedle = (token: string): string => `"token":"${token}"`;

const describe = (err: unknown): string => (err instanceof Error ? err.message : 'unknown error');
