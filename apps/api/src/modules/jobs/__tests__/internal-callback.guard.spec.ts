import * as crypto from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { InternalCallbackGuard } from '../guards/internal-callback.guard';

const SECRET = 'test-internal-secret';

function sign(timestamp: string, rawBody: string): string {
  return crypto.createHmac('sha256', SECRET).update(`${timestamp}.${rawBody}`).digest('hex');
}

function makeConfig(): ConfigService {
  return { get: () => SECRET } as unknown as ConfigService;
}

function makeConfigWithSecret(value: string | undefined): ConfigService {
  return { get: () => value } as unknown as ConfigService;
}

function makeContext(headers: Record<string, string>, rawBody: Buffer) {
  const req = { headers, rawBody };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('InternalCallbackGuard', () => {
  let guard: InternalCallbackGuard;
  let nowSeconds: number;

  beforeEach(() => {
    guard = new InternalCallbackGuard(makeConfig());
    nowSeconds = Math.floor(Date.now() / 1000);
  });

  it('should allow a correctly signed, fresh request', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const timestamp = String(nowSeconds);
    const ctx = makeContext(
      {
        'x-serendeva-signature': sign(timestamp, body.toString()),
        'x-serendeva-timestamp': timestamp,
      },
      body,
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should reject a wrong signature', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const timestamp = String(nowSeconds);
    const ctx = makeContext(
      { 'x-serendeva-signature': 'wrong'.repeat(16), 'x-serendeva-timestamp': timestamp },
      body,
    );
    expect(() => guard.canActivate(ctx)).toThrow();
  });

  it('should reject a stale timestamp (skew > 300s)', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const timestamp = String(nowSeconds - 301);
    const ctx = makeContext(
      {
        'x-serendeva-signature': sign(timestamp, body.toString()),
        'x-serendeva-timestamp': timestamp,
      },
      body,
    );
    expect(() => guard.canActivate(ctx)).toThrow();
  });

  it('should reject a body over 1MB', () => {
    const body = Buffer.alloc(1024 * 1024 + 1, 'a');
    const timestamp = String(nowSeconds);
    const ctx = makeContext(
      {
        'x-serendeva-signature': sign(timestamp, body.toString()),
        'x-serendeva-timestamp': timestamp,
      },
      body,
    );
    expect(() => guard.canActivate(ctx)).toThrow();
  });

  it('should reject a request missing the signature or timestamp header', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const ctx = makeContext({}, body);
    expect(() => guard.canActivate(ctx)).toThrow();
  });

  it('should throw at construction (fail loud) when INTERNAL_SERVICE_SECRET is unset, rather than silently accepting an empty-string HMAC key', () => {
    expect(() => new InternalCallbackGuard(makeConfigWithSecret(undefined))).toThrow();
  });

  it('should throw at construction when INTERNAL_SERVICE_SECRET is blank/whitespace-only', () => {
    expect(() => new InternalCallbackGuard(makeConfigWithSecret('   '))).toThrow();
  });

  it('should NOT accept a signature computed with an empty-string key once construction succeeds with a real secret', () => {
    const guardWithRealSecret = new InternalCallbackGuard(makeConfig());
    const body = Buffer.from(JSON.stringify({ jobId: 'job_1' }));
    const timestamp = String(nowSeconds);
    // Signature forged as if the secret were '' (the pre-fix failure mode).
    const forgedSignature = crypto
      .createHmac('sha256', '')
      .update(`${timestamp}.${body.toString()}`)
      .digest('hex');
    const ctx = makeContext(
      { 'x-serendeva-signature': forgedSignature, 'x-serendeva-timestamp': timestamp },
      body,
    );
    expect(() => guardWithRealSecret.canActivate(ctx)).toThrow();
  });
});
