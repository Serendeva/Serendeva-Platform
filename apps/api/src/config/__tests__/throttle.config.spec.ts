import { afterEach, describe, expect, it } from 'vitest';
import { throttleConfig } from '../throttle.config';

describe('throttleConfig', () => {
  const original = process.env.THROTTLE_STORAGE;
  afterEach(() => {
    if (original === undefined) delete process.env.THROTTLE_STORAGE;
    else process.env.THROTTLE_STORAGE = original;
  });

  it('keeps rate-limit counters in Redis by default', () => {
    delete process.env.THROTTLE_STORAGE;
    expect(throttleConfig().storage).toBe('redis');
  });

  it('can be switched to per-process memory (used by the test runner)', () => {
    process.env.THROTTLE_STORAGE = 'memory';
    expect(throttleConfig().storage).toBe('memory');
  });

  it('treats any other value as Redis rather than silently disabling shared limits', () => {
    process.env.THROTTLE_STORAGE = 'off';
    expect(throttleConfig().storage).toBe('redis');
  });
});
