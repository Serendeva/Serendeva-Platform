import { afterEach, describe, expect, it } from 'vitest';
import { platformConfig } from '../platform.config';

describe('platformConfig', () => {
  const original = process.env.PLATFORM_WORKER_ENABLED;
  afterEach(() => {
    if (original === undefined) delete process.env.PLATFORM_WORKER_ENABLED;
    else process.env.PLATFORM_WORKER_ENABLED = original;
  });

  it('runs the platform worker by default', () => {
    delete process.env.PLATFORM_WORKER_ENABLED;
    expect(platformConfig().workerEnabled).toBe(true);
  });

  it('can be switched off (used by the test runner and API-only instances)', () => {
    process.env.PLATFORM_WORKER_ENABLED = 'false';
    expect(platformConfig().workerEnabled).toBe(false);
  });

  it('treats any other value as enabled, so a typo never silently stops retention jobs', () => {
    process.env.PLATFORM_WORKER_ENABLED = 'off';
    expect(platformConfig().workerEnabled).toBe(true);
  });

  it('has no tombstone secret unless one is set (the purge refuses to run without it)', () => {
    const original = process.env.TOMBSTONE_HMAC_SECRET;
    try {
      delete process.env.TOMBSTONE_HMAC_SECRET;
      expect(platformConfig().tombstoneSecret).toBe('');
      process.env.TOMBSTONE_HMAC_SECRET = 'abc';
      expect(platformConfig().tombstoneSecret).toBe('abc');
    } finally {
      if (original === undefined) delete process.env.TOMBSTONE_HMAC_SECRET;
      else process.env.TOMBSTONE_HMAC_SECRET = original;
    }
  });
});
