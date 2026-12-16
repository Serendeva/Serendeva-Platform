import { PasswordTooCommonException } from './exceptions/auth.exceptions';
import { COMMON_PASSWORDS } from './password-blocklist';

const COMMON = new Set(COMMON_PASSWORDS);

/** The product's own name is the first thing someone tries for a password on this product. */
const CONTEXT_WORDS = ['serendeva'] as const;

/** The same character over and over: `aaaaaaaaaa`, `0000000000`. */
function isRepeatedCharacter(lower: string): boolean {
  return /^(.)\1+$/u.test(lower);
}

/**
 * A straight run along the digits (`1234567890`, `0987654321`, which wrap at 9 and 0) or along the
 * letters (`abcdefghij`, `jihgfedcba`).
 */
function isStraightRun(lower: string): boolean {
  const codes = [...lower].map((char) => char.codePointAt(0) ?? 0);
  if (codes.length < 2) return false;
  const steps = codes.slice(1).map((code, i) => code - (codes[i] ?? 0));
  if (/^[0-9]+$/.test(lower)) {
    const mod10 = steps.map((step) => ((step % 10) + 10) % 10);
    return mod10.every((s) => s === 1) || mod10.every((s) => s === 9);
  }
  if (/^[a-z]+$/.test(lower)) return steps.every((s) => s === 1) || steps.every((s) => s === -1);
  return false;
}

/**
 * A password that is too easy to guess: on the short list of commonly used passwords, one repeated
 * character, a straight digit or letter run, or built from the product's name. Case does not matter.
 * This is a screen for lazy choices, not a breach check (see `password-blocklist.ts`).
 */
export function isCommonPassword(password: string): boolean {
  const lower = password.toLowerCase();
  return (
    COMMON.has(lower) ||
    isRepeatedCharacter(lower) ||
    isStraightRun(lower) ||
    CONTEXT_WORDS.some((word) => lower.includes(word))
  );
}

/**
 * Refuses a new password that `isCommonPassword` flags. Call it before anything is hashed, stored or
 * consumed (a reset link must survive a rejected password). The password never reaches the message.
 */
export function assertPasswordAcceptable(password: string): void {
  if (isCommonPassword(password)) throw new PasswordTooCommonException();
}
