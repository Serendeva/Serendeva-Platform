import { describe, expect, it } from 'vitest';
import { parseJwtSecrets } from '../jwt.config';

const ACCESS = 'a'.repeat(40);
const REFRESH = 'r'.repeat(40);

describe('parseJwtSecrets', () => {
  it('uses the configured secrets', () => {
    expect(
      parseJwtSecrets({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: ACCESS,
        JWT_REFRESH_SECRET: REFRESH,
      }),
    ).toEqual({ accessSecret: ACCESS, refreshSecret: REFRESH });
  });

  it.each([undefined, 'development', 'test'])(
    'falls back to throwaway dev secrets when NODE_ENV is %j and none are set',
    (nodeEnv) => {
      const secrets = parseJwtSecrets({ NODE_ENV: nodeEnv });
      expect(secrets.accessSecret).not.toBe(secrets.refreshSecret);
      expect(secrets.accessSecret.length).toBeGreaterThan(0);
    },
  );

  it.each([
    ['access secret missing', { JWT_REFRESH_SECRET: REFRESH }],
    ['refresh secret missing', { JWT_ACCESS_SECRET: ACCESS }],
    ['access secret empty', { JWT_ACCESS_SECRET: '', JWT_REFRESH_SECRET: REFRESH }],
    ['access secret too short', { JWT_ACCESS_SECRET: 'short', JWT_REFRESH_SECRET: REFRESH }],
    ['refresh secret too short', { JWT_ACCESS_SECRET: ACCESS, JWT_REFRESH_SECRET: 'short' }],
    ['both secrets the same', { JWT_ACCESS_SECRET: ACCESS, JWT_REFRESH_SECRET: ACCESS }],
    [
      'the well-known dev secrets',
      { JWT_ACCESS_SECRET: 'dev-access-secret', JWT_REFRESH_SECRET: 'dev-refresh-secret' },
    ],
  ])('refuses to start in production with %s', (_label, env) => {
    expect(() => parseJwtSecrets({ NODE_ENV: 'production', ...env })).toThrow(/JWT_/);
  });

  it('accepts exactly 32 characters and refuses 31', () => {
    const base = { NODE_ENV: 'production', JWT_REFRESH_SECRET: REFRESH };
    expect(() => parseJwtSecrets({ ...base, JWT_ACCESS_SECRET: 'a'.repeat(32) })).not.toThrow();
    expect(() => parseJwtSecrets({ ...base, JWT_ACCESS_SECRET: 'a'.repeat(31) })).toThrow(/JWT_/);
  });

  it('never prints a secret value in the error', () => {
    const secret = 'short-but-secret';
    try {
      parseJwtSecrets({ NODE_ENV: 'production', JWT_ACCESS_SECRET: secret });
    } catch (err) {
      expect((err as Error).message).not.toContain(secret);
    }
  });
});
