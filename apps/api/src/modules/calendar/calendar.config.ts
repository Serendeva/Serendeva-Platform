import { registerAs } from '@nestjs/config';

/**
 * Calendar-owned config. Google Calendar uses its OWN OAuth client (GOOGLE_CALENDAR_*),
 * separate from auth's GOOGLE_CLIENT_ID, for credential blast-radius isolation (SECURITY.md §2.3).
 *
 * Deliberately NOT fail-loud at boot (unlike R2): events CRUD must keep working without
 * Google credentials (OPERATIONS_AND_RELIABILITY.md §7), so the Google paths check these
 * lazily and answer 503 when unset.
 */
export const calendarConfig = registerAs('calendar', () => ({
  googleClientId: process.env.GOOGLE_CALENDAR_CLIENT_ID ?? '',
  googleClientSecret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET ?? '',
  /** Must match an authorized redirect URI on the Google OAuth client exactly. */
  googleRedirectUri: process.env.GOOGLE_CALENDAR_REDIRECT_URI ?? '',
  /** Where the OAuth callback sends the user back to (mobile deep link). Fixed, never client-supplied. */
  appReturnUrl: process.env.GOOGLE_CALENDAR_RETURN_URL ?? 'serendeva://calendar/google',
  /** AES-256-GCM key for OAuth tokens at rest (SECURITY.md §4.3). */
  fieldEncryptionKey: process.env.FIELD_ENCRYPTION_KEY ?? '',
}));

export type CalendarConfig = ReturnType<typeof calendarConfig>;
