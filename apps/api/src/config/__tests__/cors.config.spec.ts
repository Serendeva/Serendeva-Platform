import { describe, expect, it } from 'vitest';
import { buildCorsOptions } from '../cors.config';

describe('buildCorsOptions', () => {
  it('allows the web and mobile origins from the environment', () => {
    const cors = buildCorsOptions({
      WEB_ORIGIN: 'https://app.test',
      MOBILE_ORIGIN: 'https://m.test',
    });
    expect(cors.origin).toEqual(['https://app.test', 'https://m.test']);
    expect(cors.credentials).toBe(true);
  });

  it('falls back to the local dev origins', () => {
    expect(buildCorsOptions({}).origin).toEqual(['http://localhost:3000', 'http://localhost:8081']);
  });

  it('lets browser clients read the idempotency and rate-limit response headers', () => {
    const exposed = buildCorsOptions({}).exposedHeaders ?? [];
    expect(exposed).toEqual(
      expect.arrayContaining([
        'Idempotent-Replayed',
        'Retry-After',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
      ]),
    );
  });

  it('keeps the allowed methods and the Idempotency-Key request header', () => {
    const cors = buildCorsOptions({});
    expect(cors.methods).toEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
    expect(cors.allowedHeaders).toEqual(
      expect.arrayContaining(['Authorization', 'Content-Type', 'Idempotency-Key']),
    );
  });
});
