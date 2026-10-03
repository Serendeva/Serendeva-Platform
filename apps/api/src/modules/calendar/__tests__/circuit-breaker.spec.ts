import { describe, expect, it, vi } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from '../integrations/circuit-breaker';

const OPTIONS = { windowMs: 30_000, errorThreshold: 0.5, minimumCalls: 4, resetMs: 30_000 };
const fail = async (): Promise<never> => {
  throw new Error('boom');
};
const ok = async (): Promise<string> => 'ok';

async function failTimes(breaker: CircuitBreaker, times: number): Promise<void> {
  for (let i = 0; i < times; i++) await breaker.exec(fail).catch(() => undefined);
}

describe('CircuitBreaker', () => {
  it('passes results and errors through while closed', async () => {
    const breaker = new CircuitBreaker(OPTIONS);
    await expect(breaker.exec(ok)).resolves.toBe('ok');
    await expect(breaker.exec(fail)).rejects.toThrow('boom');
  });

  it('does not open before the minimum number of calls', async () => {
    const breaker = new CircuitBreaker(OPTIONS);
    await failTimes(breaker, 3);
    await expect(breaker.exec(ok)).resolves.toBe('ok');
  });

  it('opens once the error rate reaches the threshold, and then fails fast', async () => {
    const breaker = new CircuitBreaker(OPTIONS);
    await failTimes(breaker, 4);

    const fn = vi.fn(ok);
    await expect(breaker.exec(fn)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(fn).not.toHaveBeenCalled();
  });

  it('stays closed when failures are below the threshold', async () => {
    const breaker = new CircuitBreaker(OPTIONS);
    for (let i = 0; i < 6; i++) await breaker.exec(ok);
    await failTimes(breaker, 2); // 2 of 8 = 25%
    await expect(breaker.exec(ok)).resolves.toBe('ok');
  });

  it('forgets failures that have aged out of the window', async () => {
    let now = 0;
    const breaker = new CircuitBreaker(OPTIONS, () => now);
    await failTimes(breaker, 3);
    now += 31_000;
    await failTimes(breaker, 1); // only 1 failure left in the window
    await expect(breaker.exec(ok)).resolves.toBe('ok');
  });

  it('lets one trial call through after the reset period and closes on success', async () => {
    let now = 0;
    const breaker = new CircuitBreaker(OPTIONS, () => now);
    await failTimes(breaker, 4);

    now += 30_000;
    await expect(breaker.exec(ok)).resolves.toBe('ok');
    await expect(breaker.exec(ok)).resolves.toBe('ok');
  });

  it('re-opens when the trial call fails', async () => {
    let now = 0;
    const breaker = new CircuitBreaker(OPTIONS, () => now);
    await failTimes(breaker, 4);

    now += 30_000;
    await expect(breaker.exec(fail)).rejects.toThrow('boom');
    await expect(breaker.exec(ok)).rejects.toBeInstanceOf(CircuitOpenError);
  });
});
