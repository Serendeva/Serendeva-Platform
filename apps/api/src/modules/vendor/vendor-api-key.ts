import { createHash, randomBytes } from 'node:crypto';

/** Marks a string as one of ours, so a leaked key is easy to spot in logs and secret scanners. */
export const VENDOR_API_KEY_PREFIX = 'srd_';
const VENDOR_API_KEY_BYTES = 32;

export interface GeneratedVendorApiKey {
  /** Shown to the vendor once and never stored. */
  readonly apiKey: string;
  /** What is stored: the lookup value for the key. */
  readonly apiKeyHash: string;
}

/**
 * SHA-256, not Argon2: the key is 256 random bits, so there is nothing to guess and a slow hash would only
 * make every authenticated request slower. A fast, deterministic hash also lets the key be found by its
 * hash (the column is unique) instead of by scanning rows.
 */
export function hashVendorApiKey(apiKey: string): string {
  return createHash('sha256').update(apiKey).digest('hex');
}

export function generateVendorApiKey(): GeneratedVendorApiKey {
  const apiKey = `${VENDOR_API_KEY_PREFIX}${randomBytes(VENDOR_API_KEY_BYTES).toString('base64url')}`;
  return { apiKey, apiKeyHash: hashVendorApiKey(apiKey) };
}

/** A key is the prefix plus 32 random bytes in base64url (43 characters). */
const WELL_FORMED_KEY = /^srd_[A-Za-z0-9_-]{43}$/;

/**
 * Cheap shape check done before hashing, so a request with a huge or obviously wrong header never reaches
 * the hash or the database. It says nothing about whether the key is valid.
 */
export function isWellFormedVendorApiKey(value: string): boolean {
  return WELL_FORMED_KEY.test(value);
}
