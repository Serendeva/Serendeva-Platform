import { createServer } from 'node:http';
import { once } from 'node:events';
import { Writable } from 'node:stream';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { describe, expect, it } from 'vitest';
import {
  getHttpLogRedact,
  getHttpLogRedactPaths,
  redactSensitiveQuery,
} from '../http-logger.config';

describe('HTTP logger redaction', () => {
  it('redacts refresh cookies from serialized response headers', async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        chunks.push(chunk.toString());
        done();
      },
    });
    const logger = pinoHttp({ redact: getHttpLogRedactPaths() }, destination);
    const server = createServer((request, response) => {
      logger(request, response);
      response.setHeader(
        'Set-Cookie',
        'serendeva_rt=refresh-token-secret; HttpOnly; SameSite=Strict',
      );
      response.end('ok');
    });
    server.listen(0, '127.0.0.1');

    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server has no TCP address');
    await fetch(`http://127.0.0.1:${address.port}`);
    await new Promise((resolve) => setImmediate(resolve));
    server.close();
    await once(server, 'close');

    const output = chunks.join('');
    expect(output).not.toContain('refresh-token-secret');
    expect(output).toContain('[Redacted]');
  });
});

const BODY_METRIC_FIELDS = [
  'height',
  'weight',
  'chest',
  'waist',
  'hips',
  'shoulderWidth',
  'armLength',
  'inseam',
  'neckCirc',
  'footLength',
  'footWidth',
] as const;

describe('HTTP logger body-metric redaction', () => {
  it.each(BODY_METRIC_FIELDS)('lists req.body.%s as a redacted path', (field) => {
    expect(getHttpLogRedactPaths()).toContain(`req.body.${field}`);
  });

  it('does not emit body-metric values in a serialized log line', () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        chunks.push(chunk.toString());
        done();
      },
    });
    const logger = pino({ redact: getHttpLogRedactPaths() }, destination);
    logger.info({ req: { body: { height: 175.25, waist: 80.75, footWidth: 9.5 } } }, 'request');

    const output = chunks.join('');
    expect(output).not.toContain('175.25');
    expect(output).not.toContain('80.75');
    expect(output).not.toContain('9.5');
  });

  it('keeps body-metric values out of real pino-http request logs', async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        chunks.push(chunk.toString());
        done();
      },
    });
    const logger = pinoHttp({ redact: getHttpLogRedactPaths() }, destination);
    const server = createServer((request, response) => {
      logger(request, response);
      request.resume();
      request.on('end', () => response.end('ok'));
    });
    server.listen(0, '127.0.0.1');

    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server has no TCP address');
    await fetch(`http://127.0.0.1:${address.port}/api/v1/users/me/body-metrics`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ height: 175.25, waist: 80.75 }),
    });
    await new Promise((resolve) => setImmediate(resolve));
    server.close();
    await once(server, 'close');

    const output = chunks.join('');
    expect(output).toContain('body-metrics');
    expect(output).not.toContain('175.25');
    expect(output).not.toContain('80.75');
  });
});

describe('HTTP logger credential headers', () => {
  it("keeps a vendor's X-Api-Key out of real pino-http request logs (BL-060)", async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        chunks.push(chunk.toString());
        done();
      },
    });
    const logger = pinoHttp({ redact: getHttpLogRedact() }, destination);
    const server = createServer((request, response) => {
      logger(request, response);
      response.end('ok');
    });
    server.listen(0, '127.0.0.1');

    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server has no TCP address');
    await fetch(`http://127.0.0.1:${address.port}/api/v1/vendor-api/analytics`, {
      headers: { 'X-Api-Key': 'srd_vendor-key-secret', Authorization: 'Bearer jwt-secret' },
    });
    await new Promise((resolve) => setImmediate(resolve));
    server.close();
    await once(server, 'close');

    const output = chunks.join('');
    expect(output).toContain('vendor-api/analytics');
    expect(output).not.toContain('vendor-key-secret');
    expect(output).not.toContain('jwt-secret');
    expect(output).toContain('[Redacted]');
  });
});

describe('redactSensitiveQuery', () => {
  it('replaces the OAuth code and state and keeps the other parameters', () => {
    const out = redactSensitiveQuery(
      '/api/v1/calendar/sync/google/callback?code=4%2Fabc&state=jwt.x.y&scope=cal',
    );
    expect(out).not.toContain('abc');
    expect(out).not.toContain('jwt.x.y');
    expect(out).toContain('scope=cal');
    expect(out.startsWith('/api/v1/calendar/sync/google/callback?')).toBe(true);
  });

  it('leaves a URL without a query string, or without sensitive parameters, alone', () => {
    expect(redactSensitiveQuery('/api/v1/jobs')).toBe('/api/v1/jobs');
    expect(redactSensitiveQuery('/api/v1/jobs?status=active')).toBe('/api/v1/jobs?status=active');
  });

  it('keeps the token and address of an email link out of a logged Referer (#308)', async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        chunks.push(chunk.toString());
        done();
      },
    });
    const logger = pinoHttp({ redact: getHttpLogRedact() }, destination);
    const server = createServer((request, response) => {
      logger(request, response);
      response.end('ok');
    });
    server.listen(0, '127.0.0.1');

    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server has no TCP address');
    await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/reset-password`, {
      headers: {
        referer: 'https://app.example.test/reset-password?email=ana%40mail.test&token=LEAKCHECK',
      },
    });
    await new Promise((resolve) => setImmediate(resolve));
    server.close();
    await once(server, 'close');

    const output = chunks.join('');
    expect(output).toContain('https://app.example.test/reset-password?');
    expect(output).not.toContain('LEAKCHECK');
    expect(output).not.toContain('ana%40mail.test');
  });

  it('censors only the URL by shape; any other redacted value becomes [Redacted]', () => {
    const { censor } = getHttpLogRedact();
    expect(censor('/cb?code=abc&x=1', ['req', 'url'])).toBe('/cb?code=%5BRedacted%5D&x=1');
    expect(censor('abc', ['req', 'headers', 'cookie'])).toBe('[Redacted]');
  });
});
