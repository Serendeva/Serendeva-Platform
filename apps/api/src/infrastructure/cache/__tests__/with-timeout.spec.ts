import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from '../with-timeout';

describe('withTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns what the work returns', async () => {
    await expect(withTimeout(Promise.resolve(42), 100, 'Redis')).resolves.toBe(42);
  });

  it('passes the work’s own error through', async () => {
    await expect(withTimeout(Promise.reject(new Error('boom')), 100, 'Redis')).rejects.toThrow(
      'boom',
    );
  });

  it('rejects, naming what timed out and how long, when the work never settles', async () => {
    vi.useFakeTimers();
    const outcome = withTimeout(new Promise<never>(() => undefined), 250, 'Redis').catch(
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(251);
    await expect(outcome).resolves.toBe('Redis did not answer within 250 ms');
  });

  it('leaves no timer behind once the work settled', async () => {
    vi.useFakeTimers();
    await withTimeout(Promise.resolve(1), 1000, 'Redis');
    expect(vi.getTimerCount()).toBe(0);
  });
});
