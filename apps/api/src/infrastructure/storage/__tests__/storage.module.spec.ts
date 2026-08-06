import { describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { requireConfig } from '../storage.service';

function makeConfig(value: unknown): ConfigService {
  return { get: () => value } as unknown as ConfigService;
}

// Verifies the fail-loud boot behavior that both StorageModule's S3_CLIENT factory
// and StorageService rely on: misconfiguration must throw at construction time, not
// surface later as a confusing SDK error on first upload.
describe('requireConfig', () => {
  it('should throw when the config value is undefined', () => {
    expect(() => requireConfig(makeConfig(undefined), 'storage.endpoint')).toThrow(
      'Missing required configuration: storage.endpoint',
    );
  });

  it('should throw when the config value is a blank/whitespace-only string', () => {
    expect(() => requireConfig(makeConfig('   '), 'storage.bucket')).toThrow(
      'Missing required configuration: storage.bucket',
    );
  });

  it('should return the value unchanged when it is a valid non-blank string', () => {
    expect(requireConfig(makeConfig('https://r2.example.test'), 'storage.endpoint')).toBe(
      'https://r2.example.test',
    );
  });
});
