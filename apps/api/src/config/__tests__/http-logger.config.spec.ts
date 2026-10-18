import { createServer } from 'node:http';
import { once } from 'node:events';
import { Writable } from 'node:stream';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { describe, expect, it } from 'vitest';
import { getHttpLogRedactPaths } from '../http-logger.config';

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
