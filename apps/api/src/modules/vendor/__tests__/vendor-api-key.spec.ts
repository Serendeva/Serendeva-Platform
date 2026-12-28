import { describe, expect, it } from 'vitest';
import {
  VENDOR_API_KEY_PREFIX,
  generateVendorApiKey,
  hashVendorApiKey,
  isWellFormedVendorApiKey,
} from '../vendor-api-key';

describe('vendor API keys', () => {
  it('makes a prefixed key of 256 random bits and returns the hash of exactly that key', () => {
    const { apiKey, apiKeyHash } = generateVendorApiKey();
    expect(apiKey.startsWith(VENDOR_API_KEY_PREFIX)).toBe(true);
    // 32 bytes in base64url is 43 characters, after the prefix.
    expect(apiKey).toMatch(/^srd_[A-Za-z0-9_-]{43}$/);
    expect(apiKeyHash).toBe(hashVendorApiKey(apiKey));
  });

  it('never returns the key as its own hash, and never repeats a key', () => {
    const keys = Array.from({ length: 50 }, () => generateVendorApiKey());
    for (const { apiKey, apiKeyHash } of keys) expect(apiKeyHash).not.toContain(apiKey);
    expect(new Set(keys.map((k) => k.apiKey)).size).toBe(50);
    expect(new Set(keys.map((k) => k.apiKeyHash)).size).toBe(50);
  });

  it('hashes to a fixed-length lowercase hex string, the same way every time', () => {
    expect(hashVendorApiKey('srd_example')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashVendorApiKey('srd_example')).toBe(hashVendorApiKey('srd_example'));
    expect(hashVendorApiKey('srd_example')).not.toBe(hashVendorApiKey('srd_Example'));
  });
});

describe('isWellFormedVendorApiKey', () => {
  it('accepts a key we generated', () => {
    expect(isWellFormedVendorApiKey(generateVendorApiKey().apiKey)).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['no prefix', 'x'.repeat(47)],
    ['too short', `srd_${'a'.repeat(42)}`],
    ['too long', `srd_${'a'.repeat(44)}`],
    ['a character outside base64url', `srd_${'a'.repeat(42)}+`],
    ['padding', `srd_${'a'.repeat(42)}=`],
    ['a newline', `srd_${'a'.repeat(42)}\n`],
  ])('rejects %s', (_name, value) => {
    expect(isWellFormedVendorApiKey(value)).toBe(false);
  });
});
