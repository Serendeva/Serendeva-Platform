import * as crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseFieldEncryptionKey, TokenCipher } from '../integrations/token-cipher';

const KEY = crypto.randomBytes(32);

describe('TokenCipher', () => {
  const cipher = new TokenCipher(KEY);

  it('round-trips a value under the same context', () => {
    const encrypted = cipher.encrypt('ya29.secret-token', 'calendar_connection:usr_1:access');
    expect(encrypted).not.toContain('ya29.secret-token');
    expect(cipher.decrypt(encrypted, 'calendar_connection:usr_1:access')).toBe('ya29.secret-token');
  });

  it('uses a fresh IV per value, so equal plaintexts encrypt differently', () => {
    expect(cipher.encrypt('same', 'ctx')).not.toBe(cipher.encrypt('same', 'ctx'));
  });

  it("refuses to decrypt under another row's context (ciphertext swapped between users)", () => {
    const encrypted = cipher.encrypt('token', 'calendar_connection:usr_1:refresh');
    expect(() => cipher.decrypt(encrypted, 'calendar_connection:usr_2:refresh')).toThrow();
  });

  it('refuses a tampered ciphertext', () => {
    const [version, iv, tag, body] = cipher.encrypt('token', 'ctx').split(':');
    const flipped = Buffer.from(body ?? '', 'base64');
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    const tampered = [version, iv, tag, flipped.toString('base64')].join(':');
    expect(() => cipher.decrypt(tampered, 'ctx')).toThrow();
  });

  it('refuses a value encrypted under a different key', () => {
    const other = new TokenCipher(crypto.randomBytes(32));
    expect(() => other.decrypt(cipher.encrypt('token', 'ctx'), 'ctx')).toThrow();
  });

  it('rejects an unrecognised payload format', () => {
    expect(() => cipher.decrypt('not-encrypted', 'ctx')).toThrow('Unrecognised');
  });
});

describe('parseFieldEncryptionKey', () => {
  it('accepts 64 hex characters', () => {
    expect(parseFieldEncryptionKey(KEY.toString('hex'))).toEqual(KEY);
  });

  it('accepts base64', () => {
    expect(parseFieldEncryptionKey(KEY.toString('base64'))).toEqual(KEY);
  });

  it('rejects a key that is not 32 bytes', () => {
    expect(() => parseFieldEncryptionKey('too-short')).toThrow('32 bytes');
    expect(() => parseFieldEncryptionKey('')).toThrow('32 bytes');
  });
});
