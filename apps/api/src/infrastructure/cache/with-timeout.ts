/**
 * Rejects if `work` has not settled within `ms` (the call itself may still finish later). The shared
 * ioredis client queues commands forever while Redis is unreachable, so anything on a request's path
 * has to race it against a deadline instead of waiting for an error that never comes.
 */
export function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not answer within ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
