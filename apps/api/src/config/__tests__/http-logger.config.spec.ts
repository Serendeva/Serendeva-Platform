import { createServer } from 'node:http';
import { once } from 'node:events';
import { Writable } from 'node:stream';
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
