import { describe, expect, it } from 'vitest';
import {
  THEME_COOKIE,
  THEME_PREFERENCES,
  parseThemePreference,
  themeAttributeFor,
  themeCookieString,
} from './theme';

describe('parseThemePreference', () => {
  it.each(THEME_PREFERENCES)('should accept the stored value %s', (preference) => {
    expect(parseThemePreference(preference)).toBe(preference);
  });

  it.each([undefined, null, '', 'Dark', 'auto', 'light ', '1'])(
    'should fall back to following the system for the unusable value %j',
    (value) => {
      expect(parseThemePreference(value)).toBe('system');
    },
  );
});

describe('themeAttributeFor', () => {
  it('should pin the page to the chosen theme', () => {
    expect(themeAttributeFor('light')).toBe('light');
    expect(themeAttributeFor('dark')).toBe('dark');
  });

  it('should leave the attribute off when following the system, so prefers-color-scheme decides', () => {
    expect(themeAttributeFor('system')).toBeUndefined();
  });
});

describe('themeCookieString', () => {
  it('should store an explicit choice for a year on every path', () => {
    expect(themeCookieString('dark')).toBe(
      `${THEME_COOKIE}=dark; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
  });

  it('should delete the cookie when the person goes back to following the system', () => {
    expect(themeCookieString('system')).toBe(`${THEME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`);
  });
});
