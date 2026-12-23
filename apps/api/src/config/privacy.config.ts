import { registerAs } from '@nestjs/config';

export interface PrivacyConfig {
  /**
   * Where people send privacy requests (access, export, deletion, a suspension question), shown in the
   * suspension email. `null` until the project has one: the email then says it will be published in the
   * privacy notice (#315).
   */
  contactEmail: string | null;
}

/** A bare address: no display name, no spaces, no CR/LF (it goes into an email body, never a header). */
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Messages name the variable, never its value. */
export function parsePrivacyConfig(
  env: Readonly<Record<string, string | undefined>>,
): PrivacyConfig {
  const contact = (env.PRIVACY_CONTACT_EMAIL ?? '').trim();
  if (contact === '') return { contactEmail: null };
  if (!ADDRESS.test(contact)) {
    throw new Error('PRIVACY_CONTACT_EMAIL must be a plain address like "privacy@domain"');
  }
  return { contactEmail: contact };
}

export const privacyConfig = registerAs('privacy', () => parsePrivacyConfig(process.env));
