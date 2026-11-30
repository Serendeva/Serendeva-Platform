import { expect } from 'vitest';

/**
 * Keys that must never appear anywhere in a response body. They name credentials and secrets, taken
 * from the Prisma columns that hold them (`User.passwordHash`, `RefreshToken.tokenHash`,
 * `CalendarConnection.accessTokenEnc|refreshTokenEnc`, `PushToken.token`) plus the request-side names
 * a careless mapper could echo back. Compared case-insensitively on the key name only.
 */
export const SECRET_KEYS: readonly string[] = [
  'password',
  'passwordhash',
  'newpassword',
  'currentpassword',
  'tokenhash',
  'refreshtoken',
  'refreshtokenenc',
  'accesstoken',
  'accesstokenenc',
  'googlerefreshtoken',
  'googleaccesstoken',
  'idtoken',
  'pushtoken',
  'token',
  'secret',
  'familyid',
  'internalservicesecret',
  'apikey',
  'apikeyhash',
];

/** Auth routes hand the caller their OWN new session tokens: that is their documented response. */
export const SESSION_TOKEN_KEYS: readonly string[] = ['accesstoken', 'refreshtoken'];

export interface SecretScan {
  /** Key names (lower case) that are allowed on this route, e.g. SESSION_TOKEN_KEYS on /auth/login. */
  readonly allowKeys?: readonly string[];
  /** Exact secret VALUES (a stored hash, a push token...) that must not occur anywhere in the body. */
  readonly values?: readonly string[];
}

/** JSON paths of every forbidden key in `value`, e.g. `data.user.passwordHash`. */
export function findSecretKeys(value: unknown, allowKeys: readonly string[] = []): string[] {
  const forbidden = new Set(SECRET_KEYS.filter((k) => !allowKeys.includes(k)));
  const found: string[] = [];
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${path}[${i}]`));
    } else if (node !== null && typeof node === 'object') {
      for (const [key, child] of Object.entries(node)) {
        const here = path === '' ? key : `${path}.${key}`;
        if (forbidden.has(key.toLowerCase())) found.push(here);
        walk(child, here);
      }
    }
  };
  walk(value, '');
  return found;
}

/** The secret values that occur in the body's JSON text (a renamed field still gives itself away). */
export function findSecretValues(value: unknown, values: readonly string[]): string[] {
  const text = JSON.stringify(value) ?? '';
  return values.filter((v) => v.length >= 8 && text.includes(v)).map((v) => `${v.slice(0, 6)}...`);
}

/** Fails when a response body carries a secret key or a known secret value. */
export function expectNoSecrets(label: string, body: unknown, scan: SecretScan = {}): void {
  expect(findSecretKeys(body, scan.allowKeys), `${label}: secret keys in the response`).toEqual([]);
  expect(findSecretValues(body, scan.values ?? []), `${label}: secret values`).toEqual([]);
}
