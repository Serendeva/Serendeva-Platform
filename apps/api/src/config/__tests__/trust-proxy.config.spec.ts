import type { INestApplication } from '@nestjs/common';
import { Controller, Get, Req } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { configureProxyTrust, parseTrustProxyHops } from '../trust-proxy.config';

describe('parseTrustProxyHops', () => {
  it.each([undefined, '', '0'])('means "no proxy" for %j', (value) => {
    expect(parseTrustProxyHops(value)).toBe(0);
  });

  it('reads the number of trusted proxy hops', () => {
    expect(parseTrustProxyHops('1')).toBe(1);
    expect(parseTrustProxyHops('2')).toBe(2);
  });

  it.each(['yes', '-1', '1.5', '11', '1 hop'])('refuses %j instead of guessing', (value) => {
    expect(() => parseTrustProxyHops(value)).toThrow(/TRUST_PROXY_HOPS/);
  });
});

@Controller('whoami')
class WhoAmIController {
  @Get()
  ip(@Req() req: { ip: string }): { ip: string } {
    return { ip: req.ip };
  }
}

describe('configureProxyTrust (real Express behind a proxy hop)', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  const boot = async (hops: string | undefined): Promise<string> => {
    const moduleRef = await Test.createTestingModule({ controllers: [WhoAmIController] }).compile();
    const express = moduleRef.createNestApplication<NestExpressApplication>();
    configureProxyTrust(express, { TRUST_PROXY_HOPS: hops });
    await express.init();
    app = express;
    // The proxy (nginx) appends the address it saw; whatever the client sent stays to the left.
    const res = await request(express.getHttpServer())
      .get('/whoami')
      .set('X-Forwarded-For', '6.6.6.6, 203.0.113.9');
    return (res.body as { ip: string }).ip;
  };

  it('without a proxy, ignores X-Forwarded-For (a client cannot pick its own address)', async () => {
    expect(await boot(undefined)).toMatch(/127\.0\.0\.1$/);
  });

  it('behind one trusted hop, uses the address the proxy appended, not the client-supplied one', async () => {
    expect(await boot('1')).toBe('203.0.113.9');
  });
});
