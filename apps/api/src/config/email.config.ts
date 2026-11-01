import { registerAs } from '@nestjs/config';

export interface EmailConfig {
  /** Empty means "no provider": emails are written to the log instead of being sent (development only). */
  resendApiKey: string;
  from: string;
}

/** `name@domain` or `Display Name <name@domain>`; no CR/LF or stray brackets, which would let a value inject mail headers. */
const FROM_PATTERN = /^(?:[^<>@\s]+@[^<>@\s]+|[^<>\r\n]+<[^<>@\s]+@[^<>@\s]+>)$/;

/**
 * Which mail provider the API uses. A `RESEND_API_KEY` selects Resend, which also needs `EMAIL_FROM`
 * (an address on a domain verified in Resend). Without a key, development falls back to logging the
 * links; production does not: the log would then hold live verification and reset tokens, so a missing
 * key or sender fails at startup (SECURITY_AUDIT_2026-10 finding 4). The test runner never sends, even if
 * a developer's `.env` holds a real key, so a test run cannot mail real (or bouncing) addresses.
 * Messages name the variable, never its value.
 */
export function parseEmailConfig(env: Readonly<Record<string, string | undefined>>): EmailConfig {
  const key = (env.RESEND_API_KEY ?? '').trim();
  const from = (env.EMAIL_FROM ?? '').trim();

  if (env.NODE_ENV === 'test') return { resendApiKey: '', from };

  if (key === '') {
    if (env.NODE_ENV === 'production') {
      throw new Error('RESEND_API_KEY must be set in production (emails are not sent without it)');
    }
    return { resendApiKey: '', from };
  }
  if (from === '') throw new Error('EMAIL_FROM must be set when RESEND_API_KEY is set');
  if (!FROM_PATTERN.test(from)) {
    throw new Error('EMAIL_FROM must be an address like "name@domain" or "Name <name@domain>"');
  }
  return { resendApiKey: key, from };
}

export const emailConfig = registerAs('email', () => parseEmailConfig(process.env));
