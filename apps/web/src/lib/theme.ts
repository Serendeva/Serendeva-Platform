/**
 * Light/dark preference (AGENTS/DESIGN_SYSTEM.md §10): the person's choice lives in a cookie so the
 * server can set `data-theme` before first paint (no flash). No cookie means "follow the system",
 * which `@serendeva/ui/tokens.css` handles with `prefers-color-scheme`.
 */

export const THEME_COOKIE = 'serendeva-theme';

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function isThemePreference(value: string): value is ThemePreference {
  return (THEME_PREFERENCES as readonly string[]).includes(value);
}

/** Reads a stored value; anything unusable means "follow the system". */
export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value && isThemePreference(value) ? value : 'system';
}

/** The `data-theme` value to pin, or `undefined` to leave the attribute off and follow the system. */
export function themeAttributeFor(preference: ThemePreference): 'light' | 'dark' | undefined {
  return preference === 'system' ? undefined : preference;
}

/** A `document.cookie` assignment that stores the choice, or deletes it for "system". */
export function themeCookieString(preference: ThemePreference): string {
  return preference === 'system'
    ? `${THEME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
    : `${THEME_COOKIE}=${preference}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
}
