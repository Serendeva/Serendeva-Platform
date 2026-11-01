import { describe, expect, it } from 'vitest';
import { parseEmailConfig } from '../email.config';

const KEY = 're_test_key_123';
const FROM = 'Séréndeva <no-reply@serendeva.com>';

describe('parseEmailConfig', () => {
  it('selects Resend when a key and a sender are set', () => {
    expect(
      parseEmailConfig({ NODE_ENV: 'production', RESEND_API_KEY: KEY, EMAIL_FROM: FROM }),
    ).toEqual({ resendApiKey: KEY, from: FROM });
  });

  it('trims whitespace around both values (a pasted secret often carries a newline)', () => {
    expect(parseEmailConfig({ RESEND_API_KEY: ` ${KEY}\n`, EMAIL_FROM: ` ${FROM} ` })).toEqual({
      resendApiKey: KEY,
      from: FROM,
    });
  });

  it.each([undefined, 'development'])(
    'falls back to the log when NODE_ENV is %j and no key is set',
    (nodeEnv) => {
      expect(parseEmailConfig({ NODE_ENV: nodeEnv }).resendApiKey).toBe('');
    },
  );

  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['only spaces', '   '],
  ])('refuses to start in production when the key is %s', (_label, key) => {
    expect(() =>
      parseEmailConfig({ NODE_ENV: 'production', RESEND_API_KEY: key, EMAIL_FROM: FROM }),
    ).toThrow('RESEND_API_KEY must be set in production');
  });

  it.each([undefined, '', '  '])('refuses a key without a sender (EMAIL_FROM=%j)', (from) => {
    expect(() => parseEmailConfig({ RESEND_API_KEY: KEY, EMAIL_FROM: from })).toThrow(
      'EMAIL_FROM must be set',
    );
  });

  it.each([
    'not-an-address',
    'Name <>',
    'Name <a@b.com> extra',
    'a@b.com\nBcc: victim@x.com',
    'Name\r\n <a@b.com>',
    '<a@b.com>',
  ])('refuses a malformed sender %j (it would end up in a mail header)', (from) => {
    expect(() => parseEmailConfig({ RESEND_API_KEY: KEY, EMAIL_FROM: from })).toThrow(
      'EMAIL_FROM must be an address',
    );
  });

  it.each(['no-reply@serendeva.com', 'Séréndeva <no-reply@serendeva.com>'])(
    'accepts the sender %j',
    (from) => {
      expect(parseEmailConfig({ RESEND_API_KEY: KEY, EMAIL_FROM: from }).from).toBe(from);
    },
  );

  it('never sends from the test runner, even when a real key is in the environment', () => {
    expect(parseEmailConfig({ NODE_ENV: 'test', RESEND_API_KEY: KEY, EMAIL_FROM: FROM })).toEqual({
      resendApiKey: '',
      from: FROM,
    });
  });

  it('names the variable and never repeats its value in an error', () => {
    const secret = 're_super_secret_value';
    try {
      parseEmailConfig({ RESEND_API_KEY: secret, EMAIL_FROM: 'bad sender' });
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain(secret);
      expect(String(err)).not.toContain('bad sender');
    }
  });
});
