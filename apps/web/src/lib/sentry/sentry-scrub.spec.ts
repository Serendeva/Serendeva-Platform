import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';
import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  scrubBreadcrumb,
  scrubEvent,
  scrubEventOrDrop,
  scrubString,
} from './sentry-scrub';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSIsImVtYWlsIjoiYUBiLmNvIn0.c2lnbmF0dXJlLXZhbHVl';
const API_KEY = 'srd_3f9a1c2b7d8e4f60a1b2c3d4e5f6a7b8';
const PHOTO_KEY = 'tmp/body-photos/u-123/job-9/front.jpg';
const GARMENT_KEY = 'users/u-123/garments/g-1/original.webp';

/** A browser error event carrying every kind of private data the web app could ever hold. */
function leakyEvent(): ErrorEvent {
  return {
    type: undefined,
    event_id: 'abc',
    level: 'error',
    platform: 'javascript',
    message: `Sign-in failed for vendor@example.com with Bearer ${JWT}`,
    exception: {
      values: [
        {
          type: 'Error',
          value: `upload ${PHOTO_KEY} failed; chest=96 waist: 81 apiKey=${API_KEY}`,
          stacktrace: {
            frames: [{ filename: 'app:///_next/static/chunks/page.js?token=abc', lineno: 1 }],
          },
        },
      ],
    },
    request: {
      url: `https://portal.example/catalog?search=coat&access_token=${JWT}#frag`,
      headers: { 'User-Agent': 'Chrome', Authorization: `Bearer ${JWT}`, Cookie: 'rt=secret' },
      cookies: { rt: 'secret' },
      data: { email: 'vendor@example.com', password: 'hunter2' },
    },
    user: { id: 'u-123', email: 'vendor@example.com', ip_address: '203.0.113.9' },
    extra: { measurements: { hips: 99 }, refreshToken: 'r' },
    tags: { request_id: 'req-1', email: 'vendor@example.com' },
    contexts: {
      trace: { trace_id: 't', span_id: 's' },
      bodyMetrics: { height: 170 },
      browser: { name: 'Chrome', version: '159' },
    },
    breadcrumbs: [
      {
        category: 'fetch',
        data: {
          url: `http://localhost:3001/api/v1/vendors/me?key=${API_KEY}`,
          method: 'POST',
          status_code: 201,
          response: API_KEY,
        },
      },
      {
        category: 'console',
        message: `copied ${API_KEY} for vendor@example.com`,
        data: { arguments: [API_KEY] },
      },
    ],
  };
}

describe('scrubString', () => {
  it.each([
    ['a JWT', `token ${JWT}`, JWT],
    ['a vendor API key', `key ${API_KEY}`, API_KEY],
    ['an email', 'mail vendor@example.com', 'vendor@example.com'],
    ['a body-photo key', `at ${PHOTO_KEY}`, 'front.jpg'],
    ['a stored photo key', `at ${GARMENT_KEY}`, 'original.webp'],
    ['a measurement', 'shoulderWidth: 44', '44'],
    ['a bearer token', 'Authorization: Bearer abcdef123456', 'abcdef123456'],
  ])('should remove %s', (_kind, input, secret) => {
    expect(scrubString(input)).not.toContain(secret);
  });

  it('should keep ordinary text readable', () => {
    expect(scrubString('Catalog request failed with 500')).toBe('Catalog request failed with 500');
  });
});

describe('scrubEvent', () => {
  const sent = JSON.stringify(scrubEvent(leakyEvent()));

  it.each([
    ['the JWT', JWT],
    ['the vendor API key', API_KEY],
    ['the email', 'vendor@example.com'],
    ['the body-photo key', PHOTO_KEY],
    ['the measurement values', '"hips":99'],
    ['the chest value', 'chest=96'],
    ['the password', 'hunter2'],
    ['the refresh cookie', 'rt=secret'],
    ['the IP address', '203.0.113.9'],
    ['the URL fragment', '#frag'],
  ])('should send no trace of %s', (_kind, secret) => {
    expect(sent).not.toContain(secret);
  });

  it('should drop request bodies, cookies, extra data and custom contexts entirely', () => {
    const event = scrubEvent(leakyEvent());

    expect(event.request).not.toHaveProperty('data');
    expect(event.request).not.toHaveProperty('cookies');
    expect(event).not.toHaveProperty('extra');
    expect(event.contexts).not.toHaveProperty('bodyMetrics');
  });

  it('should keep what is needed to debug: the error type, the page path, the user id and the trace', () => {
    const event = scrubEvent(leakyEvent());

    expect(event.exception?.values?.[0]?.type).toBe('Error');
    expect(event.request?.url).toContain('https://portal.example/catalog');
    expect(event.request?.headers).toEqual({ 'User-Agent': 'Chrome' });
    expect(event.user).toEqual({ id: 'u-123' });
    expect(event.tags).toEqual({ request_id: 'req-1' });
    expect(event.contexts?.trace).toMatchObject({ trace_id: 't' });
    expect(event.level).toBe('error');
  });

  it('should keep query keys but not their values', () => {
    expect(scrubEvent(leakyEvent()).request?.url).toBe(
      `https://portal.example/catalog?search=${REDACTED}&access_token=${REDACTED}`,
    );
  });
});

describe('scrubBreadcrumb', () => {
  it('should keep only the URL, method and status of a request, with the URL scrubbed', () => {
    const crumb = scrubBreadcrumb(leakyEvent().breadcrumbs?.[0] as Breadcrumb);

    expect(crumb.data).toEqual({
      url: `http://localhost:3001/api/v1/vendors/me?key=${REDACTED}`,
      method: 'POST',
      status_code: 201,
    });
  });

  it('should scrub console messages and drop their raw arguments', () => {
    const crumb = scrubBreadcrumb(leakyEvent().breadcrumbs?.[1] as Breadcrumb);

    expect(JSON.stringify(crumb)).not.toContain(API_KEY);
    expect(JSON.stringify(crumb)).not.toContain('vendor@example.com');
  });
});

describe('scrubEventOrDrop', () => {
  it('should drop the event rather than send it raw when scrubbing throws', () => {
    const hostile = leakyEvent();
    Object.defineProperty(hostile, 'message', {
      enumerable: true,
      get: () => {
        throw new Error('boom');
      },
    });

    expect(scrubEventOrDrop(hostile)).toBeNull();
  });
});

describe('scrubString on hostile and ordinary input', () => {
  it('should stay fast on a long run of sensitive-looking words (no catastrophic backtracking)', () => {
    for (const input of ['.token'.repeat(1400), '-email'.repeat(1400), 'a_password'.repeat(800)]) {
      const started = performance.now();
      scrubString(input);
      expect(performance.now() - started).toBeLessThan(100);
    }
  });

  it('should keep API routes that name the signed-in account readable', () => {
    expect(scrubString('GET /api/v1/vendors/me/api-keys failed')).toBe(
      'GET /api/v1/vendors/me/api-keys failed',
    );
    expect(scrubString('GET /api/v1/users/me/avatar failed')).toBe(
      'GET /api/v1/users/me/avatar failed',
    );
  });

  it('should leave a word that only contains a measurement name alone', () => {
    expect(scrubString('max-height: 100px')).toBe('max-height: 100px');
    expect(scrubString('height: 180')).toBe(`height: ${REDACTED}`);
  });

  it('should still scrub sensitive keys written in any case style', () => {
    expect(scrubString('accessToken=abc123')).toBe(`accessToken=${REDACTED}`);
    expect(scrubString('x-api-key: k-1')).toBe(`x-api-key: ${REDACTED}`);
    expect(scrubString('passwordHash="x"')).toBe(`passwordHash="${REDACTED}"`);
    expect(scrubString('user_email: a')).toBe(`user_email: ${REDACTED}`);
  });
});

describe('scrubEvent and Sentry-side IP inference', () => {
  it('should keep the SDK settings that tell Sentry never to infer the visitor IP', () => {
    const event = scrubEvent({
      sdk: { name: 'sentry.javascript.nextjs', version: '11.6.0', settings: { infer_ip: 'never' } },
    });

    expect(event.sdk?.settings).toEqual({ infer_ip: 'never' });
  });

  it('should drop a malformed breadcrumb instead of the whole event', () => {
    const event = scrubEvent({
      message: 'x',
      breadcrumbs: [null, { message: 'ok' }] as unknown as Breadcrumb[],
    });

    expect(event.breadcrumbs).toEqual([{ message: 'ok' }]);
  });
});
