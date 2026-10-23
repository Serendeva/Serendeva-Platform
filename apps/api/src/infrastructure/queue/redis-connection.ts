import type { RedisOptions } from 'ioredis';

/** `{ prefix }` for a BullMQ Queue / Worker / QueueEvents when one is configured, else nothing (BullMQ's own "bull"). */
export function bullPrefixOption(prefix: string | undefined): { prefix?: string } {
  return prefix ? { prefix } : {};
}

/**
 * BullMQ connection options from a Redis URL. Plain host/port options let BullMQ own (and duplicate)
 * the connection. `rediss://` switches TLS on, which managed Redis (Upstash) requires; the path is the
 * database index; credentials are percent-decoded.
 */
export function toBullConnection(redisUrl: string): RedisOptions & {
  maxRetriesPerRequest: null;
} {
  const url = new URL(redisUrl);
  const db = Number(url.pathname.slice(1));
  return {
    host: url.hostname,
    port: Number(url.port) || 6379,
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: url.pathname.length > 1 && Number.isInteger(db) ? db : undefined,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    // BullMQ requires commands to wait for Redis rather than fail.
    maxRetriesPerRequest: null,
  };
}
