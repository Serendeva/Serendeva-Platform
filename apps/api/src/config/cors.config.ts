import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/**
 * CORS for the HTTP API. Browsers hide every response header that is not CORS-safelisted unless it is
 * listed in `exposedHeaders`, so the headers web clients need to read are listed here.
 */
export function buildCorsOptions(env: Readonly<Record<string, string | undefined>>): CorsOptions {
  return {
    origin: [
      env.WEB_ORIGIN ?? 'http://localhost:3000',
      env.MOBILE_ORIGIN ?? 'http://localhost:8081',
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
    exposedHeaders: [
      'Idempotent-Replayed',
      'Retry-After',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
    ],
  };
}
