import { describe, expect, it } from 'vitest';
import { parsePrivacyConfig } from '../privacy.config';

describe('parsePrivacyConfig (#315)', () => {
  it('has no contact address until one is set', () => {
    expect(parsePrivacyConfig({})).toEqual({ contactEmail: null });
    expect(parsePrivacyConfig({ PRIVACY_CONTACT_EMAIL: '   ' })).toEqual({ contactEmail: null });
  });

  it('takes a plain address, trimmed', () => {
    expect(parsePrivacyConfig({ PRIVACY_CONTACT_EMAIL: ' privacy@serendeva.com\n' })).toEqual({
      contactEmail: 'privacy@serendeva.com',
    });
  });

  it.each([
    'not-an-address',
    'a@b',
    'Name <privacy@serendeva.com>',
    'a@b.com\r\nBcc: x@y.com',
    'a b@c.com',
  ])('refuses %j at startup, without repeating it', (value) => {
    expect(() => parsePrivacyConfig({ PRIVACY_CONTACT_EMAIL: value })).toThrow(
      /PRIVACY_CONTACT_EMAIL/,
    );
    try {
      parsePrivacyConfig({ PRIVACY_CONTACT_EMAIL: value });
    } catch (err) {
      expect(String(err)).not.toContain(value);
    }
  });
});
