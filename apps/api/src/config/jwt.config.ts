import { registerAs } from '@nestjs/config';

const MIN_SECRET_LENGTH = 32;
/** Throwaway secrets for local development and tests only; never accepted in production. */
const DEV_ACCESS_SECRET = 'dev-access-secret';
const DEV_REFRESH_SECRET = 'dev-refresh-secret';

/**
 * Signing secrets for the access and refresh tokens. Outside production a missing secret falls back to a
 * throwaway one so `pnpm dev` works with an empty env. In production a missing, short, shared or
 * well-known secret fails at startup: those fallbacks are public, so booting on them would let anyone
 * forge a token for any account. Error messages name the variable, never its value.
 */
export function parseJwtSecrets(env: Readonly<Record<string, string | undefined>>): {
  accessSecret: string;
  refreshSecret: string;
} {
  const access = env.JWT_ACCESS_SECRET;
  const refresh = env.JWT_REFRESH_SECRET;
  if (env.NODE_ENV !== 'production') {
    return {
      accessSecret: access || DEV_ACCESS_SECRET,
      refreshSecret: refresh || DEV_REFRESH_SECRET,
    };
  }
  const accessSecret = requireProductionSecret('JWT_ACCESS_SECRET', access);
  const refreshSecret = requireProductionSecret('JWT_REFRESH_SECRET', refresh);
  if (accessSecret === refreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ in production');
  }
  return { accessSecret, refreshSecret };
}

function requireProductionSecret(name: string, value: string | undefined): string {
  if (value === undefined || value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `${name} must be set to at least ${MIN_SECRET_LENGTH} characters in production`,
    );
  }
  if (value === DEV_ACCESS_SECRET || value === DEV_REFRESH_SECRET) {
    throw new Error(`${name} must not be the development default in production`);
  }
  return value;
}

export const jwtConfig = registerAs('jwt', () => ({
  ...parseJwtSecrets(process.env),
  accessTtl: parseInt(process.env.JWT_ACCESS_TTL ?? '900', 10),
  refreshTtl: parseInt(process.env.JWT_REFRESH_TTL ?? '604800', 10),
}));
