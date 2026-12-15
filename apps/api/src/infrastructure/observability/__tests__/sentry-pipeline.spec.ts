import { Body, Controller, Post, Query, Req } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import type { Request } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from '../../../common/filters/all-exceptions.filter';
import { initSentry } from '../sentry-init';

/**
 * The real SDK, the real options and the real exception filter, with the network replaced by a transport
 * that keeps the serialised envelopes. Every secret below is a unique sentinel, so finding one in an
 * envelope means it left the process.
 */
const SENTINELS = {
  password: 'pw-SENTINEL-7f3a',
  jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJTRU5USU5FTC11c2VyIn0.c2VudGluZWwtc2lnbmF0dXJl',
  bearer: 'SENTINEL-bearer-9d2c41',
  cookie: 'SENTINEL-refresh-cookie-5b',
  email: 'sentinel.person@example.com',
  // Not plain numbers: an envelope carries float timestamps, and a sentinel such as '77.25' is a substring of
  // 1796796377.25..., so the "must not contain" checks failed once in a while for no reason.
  chest: '97.31cm-SENTINEL',
  weight: '77.25kg-SENTINEL',
  queryValue: 'SENTINEL-query-value-3e',
  signature: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  objectSecret: 'pw-SENTINEL-object-1c',
} as const;

const envelopes: string[] = [];
const rawEvents: string[] = [];

@Controller()
class BoomController {
  @Post('boom')
  boom(@Body() body: Record<string, unknown>, @Req() req: Request, @Query() _q: unknown): never {
    const scope = Sentry.getIsolationScope();
    // Everything the SDK's integrations (or a careless future developer) could attach to the event.
    scope.setSDKProcessingMetadata({
      normalizedRequest: {
        method: 'POST',
        url: `http://localhost${req.originalUrl}`,
        query_string: req.originalUrl.split('?')[1] ?? '',
        headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)])),
        cookies: { refresh_token: SENTINELS.cookie },
        data: body,
      },
    });
    scope.setUser({ id: 'ckv-user-1', email: SENTINELS.email, ip_address: '203.0.113.77' });
    scope.setExtra('body', body);
    scope.setContext('custom', { password: SENTINELS.password, chest: SENTINELS.chest });
    Sentry.addBreadcrumb({
      category: 'console',
      message: `login attempt ${SENTINELS.email} password=${SENTINELS.password}`,
      data: { arguments: [body] },
    });
    throw new Error(
      `Failed for ${SENTINELS.email}: password=${SENTINELS.password} token ${SENTINELS.jwt} ` +
        `url https://r2.example.com/k.webp?X-Amz-Signature=${SENTINELS.signature} chest=${SENTINELS.chest}`,
    );
  }

  @Post('boom-object')
  boomObject(): never {
    throw { password: SENTINELS.objectSecret, chest: SENTINELS.chest };
  }

  @Post('transaction')
  async transaction(@Query('token') token: string): Promise<{ ok: boolean }> {
    await Sentry.startSpan({ name: 'POST /transaction', op: 'http.server' }, async () => {
      await Sentry.startSpan(
        {
          name: `GET https://r2.example.com/k.webp?X-Amz-Signature=${SENTINELS.signature}`,
          op: 'http.client',
          attributes: {
            'url.full': `https://r2.example.com/k.webp?token=${token}`,
            'http.query': `token=${token}`,
            'db.statement': `SELECT * FROM users WHERE email = '${SENTINELS.email}'`,
          },
        },
        () => undefined,
      );
    });
    return { ok: true };
  }
}

function everything(): string {
  return envelopes.join('\n');
}

describe('Sentry pipeline (real SDK, fake transport)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    initSentry(
      {
        SENTRY_DSN: 'https://public@o0.ingest.sentry.io/0',
        NODE_ENV: 'test',
        SENTRY_TRACES_SAMPLE_RATE: '1',
        // A release switches on release-health sessions, whose items carry the client IP and user agent;
        // CI has one (the git SHA), a laptop does not, which hid this once.
        SENTRY_RELEASE: 'test-release-1',
      },
      (options) =>
        Sentry.createTransport(options, (req) => {
          envelopes.push(
            typeof req.body === 'string' ? req.body : Buffer.from(req.body).toString(),
          );
          return Promise.resolve({ statusCode: 200 });
        }),
    );
    // Runs before beforeSend: proves the sentinels really were on the event the SDK built.
    Sentry.addEventProcessor((event) => {
      if (event.type === undefined) rawEvents.push(JSON.stringify(event));
      return event;
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [BoomController],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await Sentry.flush(2000);
  });

  afterAll(async () => {
    await app.close();
    await Sentry.close(2000);
  });

  it('sends a failing request as one event with the request id and no sensitive value', async () => {
    envelopes.length = 0;
    rawEvents.length = 0;

    const res = await request(app.getHttpServer())
      .post(`/boom?next=${SENTINELS.queryValue}`)
      .set('Authorization', `Bearer ${SENTINELS.bearer}`)
      .set('Cookie', `refresh_token=${SENTINELS.cookie}`)
      .send({
        email: SENTINELS.email,
        password: SENTINELS.password,
        height: 181.4,
        weight: SENTINELS.weight,
        chest: SENTINELS.chest,
      });
    await Sentry.flush(2000);

    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ success: false, error: { code: 'INTERNAL_ERROR' } });

    // Not vacuous: the event the SDK built did carry the secrets.
    const raw = rawEvents.join('\n');
    for (const value of [SENTINELS.password, SENTINELS.email, SENTINELS.chest, SENTINELS.cookie]) {
      expect(raw).toContain(value);
    }

    // ...and the useful parts survive the scrubbing.
    const sent = everything();
    expect(sent).toContain('"type":"Error"');
    expect(sent).toContain('Failed for [email]');
    expect(sent).toContain('ckv-user-1');
    expect(sent).toContain('"method":"POST"');
    expect(sent).toContain('"url":"http://localhost/boom"');
    expect(sent.toLowerCase()).toContain('"content-type"');

    for (const [name, secret] of Object.entries(SENTINELS)) {
      expect(sent, `${name} leaked`).not.toContain(secret);
    }
    // Release health ("sessions") is not used: its items carry the client IP and user agent and skip beforeSend.
    expect(sent, 'a session item was sent').not.toMatch(/"type":"sessions?"/);
    for (const field of [
      '"authorization"',
      '"cookie"',
      '"cookies"',
      '203.0.113.77',
      'ip_address',
      'normalizedRequest',
    ]) {
      expect(sent.toLowerCase(), `${field} leaked`).not.toContain(field.toLowerCase());
    }
  });

  it('sends a thrown plain object without its values', async () => {
    envelopes.length = 0;
    const res = await request(app.getHttpServer()).post('/boom-object').send({});
    await Sentry.flush(2000);

    expect(res.status).toBe(500);
    expect(everything()).not.toBe('');
    expect(everything()).not.toContain(SENTINELS.objectSecret);
    expect(everything()).not.toContain(SENTINELS.chest);
  });

  it('scrubs transactions and their spans when tracing is on', async () => {
    envelopes.length = 0;
    const r = await request(app.getHttpServer())
      .post(`/transaction?token=${SENTINELS.queryValue}`)
      .send({});
    expect(r.status).toBe(201);
    // The request's own transaction is sent when the response has closed, after supertest returns.
    await vi.waitFor(async () => {
      await Sentry.flush(500);
      expect(everything()).toContain('"type":"transaction"');
    });

    const sent = everything();
    expect(sent).toContain('"type":"transaction"');
    expect(sent).toContain('"op":"http.client"');
    for (const secret of [SENTINELS.queryValue, SENTINELS.signature, SENTINELS.email]) {
      expect(sent).not.toContain(secret);
    }
    expect(sent).not.toContain('db.statement');
  });
});
