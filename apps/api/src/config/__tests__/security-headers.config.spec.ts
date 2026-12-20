import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { areApiDocsEnabled, helmetOptions } from '../security-headers.config';

describe('areApiDocsEnabled', () => {
  it('is off in production, where the API surface is not for browsing', () => {
    expect(areApiDocsEnabled({ NODE_ENV: 'production' })).toBe(false);
  });

  it.each(['development', 'staging', 'test', ''])('is on when NODE_ENV is "%s"', (env) => {
    expect(areApiDocsEnabled({ NODE_ENV: env })).toBe(true);
  });

  it('is on when NODE_ENV is not set (a developer running the API by hand)', () => {
    expect(areApiDocsEnabled({})).toBe(true);
  });
});

describe('helmetOptions', () => {
  const app = express()
    .use(helmet(helmetOptions()))
    .get('/ping', (_req, res) => res.send('ok'));

  it('refuses to be framed: X-Frame-Options DENY and frame-ancestors none', async () => {
    const res = await request(app).get('/ping');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  });

  it('keeps the other Helmet defaults: a one-year HSTS with subdomains, nosniff, a CSP of its own', async () => {
    const res = await request(app).get('/ping');
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
  });
});
