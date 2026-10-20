import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

  it('keeps the allowed methods', () => {
    expect(buildCorsOptions({}).methods).toEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
  });

  describe('as a real CORS middleware', () => {
    let app: INestApplication;
    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({}).compile();
      app = moduleRef.createNestApplication();
      app.enableCors(buildCorsOptions({}));
      await app.init();
    });
    afterAll(async () => {
      await app?.close();
    });

    // No allowlist of request headers: whatever header a client sends keeps working (Idempotency-Key,
    // tracing headers added later, ...), as it did before CORS was configured here.
    it('lets a preflight ask for any request header', async () => {
      const res = await request(app.getHttpServer())
        .options('/anything')
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'POST')
        .set(
          'Access-Control-Request-Headers',
          'authorization, idempotency-key, x-brand-new-header',
        );
      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-headers']).toBe(
        'authorization, idempotency-key, x-brand-new-header',
      );
    });

    it('exposes the idempotency and rate-limit headers on real responses', async () => {
      const res = await request(app.getHttpServer())
        .get('/anything')
        .set('Origin', 'http://localhost:3000');
      expect(res.headers['access-control-expose-headers']).toContain('Idempotent-Replayed');
      expect(res.headers['access-control-expose-headers']).toContain('Retry-After');
    });
  });
});
