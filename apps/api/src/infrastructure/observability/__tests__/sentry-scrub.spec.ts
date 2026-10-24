import type { Breadcrumb, Event } from '@sentry/nestjs';
import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  scrubBreadcrumb,
  scrubEvent,
  scrubEventOrDrop,
  scrubString,
  scrubValue,
} from '../sentry-scrub';

// Realistic fixtures. The JWT parts are random base64url, not a real token.
const ACCESS_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJja3Z4MDAwMDEiLCJ0eXBlIjoiYWNjZXNzIiwiZXhwIjoxNzk5OTk5OTk5fQ.Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZjEyMzQ';
const SIGNED_URL =
  'https://acct.r2.cloudflarestorage.com/serendeva-prod/users/ckv1/garments/ckg2.webp?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAEXAMPLE%2F20261023%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261023T101500Z&X-Amz-Expires=3600&X-Amz-Signature=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';

describe('scrubString', () => {
  it('removes a JWT', () => {
    const out = scrubString(`jwt malformed: ${ACCESS_JWT}`);
    expect(out).not.toContain('eyJhbGci');
    expect(out).not.toContain('Zm9vYmFy');
  });

  it('removes a bearer token and a basic credential, keeping the scheme', () => {
    expect(scrubString('Authorization: Bearer abc123def456ghi789')).not.toContain('abc123');
    expect(scrubString('failed with Bearer abc123def456ghi789')).toBe('failed with Bearer [token]');
    expect(scrubString('Basic dXNlcjpwYXNzd29yZA==')).toBe('Basic [token]');
  });

  it('removes the signature, credential and date of an R2 signed URL but keeps the path', () => {
    const out = scrubString(`NoSuchKey fetching ${SIGNED_URL}`);
    expect(out).not.toContain('9f86d081884c7d65');
    expect(out).not.toContain('AKIAEXAMPLE');
    expect(out).not.toContain('20261023T101500Z');
    expect(out).toContain('users/ckv1/garments/ckg2.webp');
    expect(out).toContain('X-Amz-Signature=[redacted]');
  });

  it('removes signed-URL parameters even when only the query string was logged', () => {
    const out = scrubString(
      'X-Amz-Date=20261023T101500Z&X-Amz-Expires=3600&X-Amz-Signature=9f86d081884c7d65',
    );
    expect(out).toBe('X-Amz-Date=[redacted]&X-Amz-Expires=[redacted]&X-Amz-Signature=[redacted]');
  });

  it('removes every query value of any URL, keeping the keys', () => {
    expect(scrubString('GET /api/v1/wardrobe?search=black+coat&page=2 -> 500')).toBe(
      'GET /api/v1/wardrobe?search=[redacted]&page=[redacted] -> 500',
    );
  });

  it('removes an email address', () => {
    const out = scrubString('Unique constraint failed for user dilma.perera@example.com');
    expect(out).not.toContain('dilma.perera');
    expect(out).toContain('[email]');
  });

  it.each([
    ['{"email":"a@b.lk","password":"Hunter2!pass"}', 'Hunter2!pass'],
    ['password=Hunter2!pass&email=x', 'Hunter2!pass'],
    ["password: 'Hunter2 pass'", 'Hunter2 pass'],
    ['refreshToken=opaque-value-123', 'opaque-value-123'],
    ['{"idToken":"google-id-token-value"}', 'google-id-token-value'],
    ['client_secret = s3cr3t-value', 's3cr3t-value'],
  ])('removes the value of a sensitive key in %j', (input, secret) => {
    const out = scrubString(input);
    expect(out).not.toContain(secret);
    expect(out).toContain(REDACTED);
  });

  it('removes body measurements written as JSON or key=value', () => {
    const out = scrubString(
      'PUT /users/me/measurements {"height":181.4,"weight":77.25,"chest":97.31,"waist":"82.6"}',
    );
    for (const value of ['181.4', '77.25', '97.31', '82.6']) expect(out).not.toContain(value);
    expect(scrubString('hips=101.9')).not.toContain('101.9');
  });

  it('removes a cookie line whole', () => {
    const out = scrubString('Cookie: refresh_token=abc.def.ghi; theme=dark; locale=si');
    expect(out).not.toContain('abc.def.ghi');
    expect(out).not.toContain('theme=dark');
  });

  it('removes a body-photo key', () => {
    expect(scrubString('missing tmp/body-photos/ckv1/front-9f2.jpg in bucket')).toBe(
      'missing tmp/body-photos/[redacted] in bucket',
    );
  });

  it('removes a long hex secret', () => {
    const hmac = 'a'.repeat(64);
    expect(scrubString(`signature ${hmac}`)).not.toContain(hmac);
  });

  it('leaves an ordinary error message alone', () => {
    const message = 'Cannot read properties of undefined (reading "id") at GarmentService.create';
    expect(scrubString(message)).toBe(message);
  });

  it('is idempotent', () => {
    const dirty = `Bearer abc123def456ghi789 ${ACCESS_JWT} ${SIGNED_URL} a@b.lk {"password":"x1y2z3","height":180} password=zzz9 Cookie: a=b tmp/body-photos/u/f.jpg`;
    const once = scrubString(dirty);
    expect(scrubString(once)).toBe(once);
  });

  it('bounds a huge string instead of running the patterns over all of it', () => {
    const out = scrubString('a'.repeat(1_000_000));
    expect(out.length).toBeLessThan(10_000);
    expect(scrubString(out)).toBe(out);
  });
});

describe('scrubValue', () => {
  it('redacts the value of a sensitive key at any depth, in arrays too', () => {
    const out = scrubValue({
      a: [{ b: { password: 'pw-1', height: 181, note: 'ok' } }],
      refreshToken: 'rt',
      Authorization: 'Bearer x',
    });
    expect(JSON.stringify(out)).not.toMatch(/pw-1|181|"rt"|Bearer x/);
    expect(JSON.stringify(out)).toContain('"note":"ok"');
  });

  it('survives circular references, deep nesting and odd values', () => {
    const loop: Record<string, unknown> = { name: 'loop' };
    loop.self = loop;
    loop.list = [loop];
    let deep: Record<string, unknown> = { leaf: 'secret@leak.com' };
    for (let i = 0; i < 50; i++) deep = { next: deep };
    const out = scrubValue({ loop, deep, big: 10n, fn: () => 1, sym: Symbol('x'), nothing: null });
    const json = JSON.stringify(out);
    expect(json).toContain('[circular]');
    expect(json).toContain('[truncated]');
    expect(json).not.toContain('leak.com');
    expect(JSON.parse(json)).toMatchObject({ big: '10', nothing: null });
  });
});

describe('scrubBreadcrumb', () => {
  it('keeps the URL (query values removed), method and status of an HTTP breadcrumb and drops the rest', () => {
    const crumb: Breadcrumb = {
      type: 'http',
      category: 'http',
      timestamp: 1,
      data: {
        url: `${SIGNED_URL}#frag`,
        method: 'GET',
        status_code: 403,
        request_body: { password: 'pw' },
        headers: { authorization: 'Bearer abc123def456' },
      },
    };
    const out = scrubBreadcrumb(crumb);
    expect(out.data).toEqual({
      url: expect.stringContaining('X-Amz-Signature=[redacted]'),
      method: 'GET',
      status_code: 403,
    });
    expect(JSON.stringify(out)).not.toMatch(/pw|abc123|frag|9f86d081/);
  });

  it('scrubs a console breadcrumb message and drops its arguments', () => {
    const out = scrubBreadcrumb({
      category: 'console',
      message: 'login failed for dilma@example.com',
      data: { arguments: [{ password: 'pw' }], logger: 'console' },
    });
    expect(out.message).toBe('login failed for [email]');
    expect(out.data).toEqual({});
  });
});

/** What the SDK would hand to beforeSend for a failed login, with everything it can attach. */
function leakyEvent(): Event {
  return {
    event_id: 'e1',
    level: 'error',
    platform: 'node',
    environment: 'production',
    release: 'abc1234',
    server_name: 'serendeva-api-7f9c',
    message: `Login failed for dilma@example.com with ${ACCESS_JWT}`,
    exception: {
      values: [
        {
          type: 'Error',
          value: `Invalid token: ${ACCESS_JWT} for dilma@example.com`,
          mechanism: { type: 'generic', handled: false, data: { password: 'pw-from-mechanism' } },
          stacktrace: {
            frames: [
              {
                filename: '/app/dist/modules/auth/auth.service.js',
                function: 'AuthService.login',
                lineno: 41,
                vars: {
                  password: 'pw-from-frame-vars',
                  dto: { chest: 97.31 },
                  input: 'plain-local-variable-value',
                },
              },
            ],
          },
        },
      ],
    },
    request: {
      method: 'POST',
      url: 'https://api.serendeva.lk/api/v1/auth/login?next=%2Fcloset&token=qs-token',
      query_string: 'next=%2Fcloset&token=qs-token',
      data: '{"email":"dilma@example.com","password":"Hunter2!pass"}',
      cookies: { refresh_token: 'cookie-refresh-jwt' },
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'serendeva-mobile/1.0',
        Authorization: 'Bearer header-token-abc123',
        Cookie: 'refresh_token=cookie-refresh-jwt',
        'X-Forwarded-For': '203.0.113.9',
      },
      env: { REMOTE_ADDR: '203.0.113.9' },
    },
    user: { id: 'ckv1', email: 'dilma@example.com', username: 'dilma', ip_address: '203.0.113.9' },
    tags: { request_id: '42', runtime: 'node', customer: 'dilma@example.com' },
    extra: { body: { password: 'pw-extra' }, height: 181 },
    contexts: {
      runtime: { name: 'node', version: 'v22.22.1' },
      os: { name: 'Linux', version: '6.1', kernel_version: '#1 SMP host-secret' },
      device: { name: 'my-laptop', memory_size: 1 },
      culture: { timezone: 'Asia/Colombo' },
      trace: { trace_id: 't', span_id: 's', data: { 'url.full': SIGNED_URL } },
      measurements: { height: 181, weight: 77.25, chest: 97.31 },
    },
    breadcrumbs: [
      { category: 'console', message: 'user dilma@example.com', data: { arguments: ['pw'] } },
    ],
    sdkProcessingMetadata: {
      normalizedRequest: { headers: { authorization: 'Bearer meta-token' } },
      dynamicSamplingContext: { trace_id: 't', environment: 'production' },
    },
  } as unknown as Event;
}

describe('scrubEvent', () => {
  const out = scrubEvent(leakyEvent());
  const json = JSON.stringify(out);

  it.each([
    'dilma@example.com',
    'Hunter2!pass',
    'qs-token',
    'cookie-refresh-jwt',
    'header-token-abc123',
    '203.0.113.9',
    'pw-from-mechanism',
    'pw-from-frame-vars',
    'plain-local-variable-value',
    'pw-extra',
    'meta-token',
    'serendeva-api-7f9c',
    'my-laptop',
    'host-secret',
    '97.31',
    '77.25',
    'eyJhbGci',
    'X-Forwarded-For',
    'Asia/Colombo',
  ])('does not contain %s anywhere in the serialised event', (leak) => {
    expect(json).not.toContain(leak);
  });

  it('keeps what makes the event useful', () => {
    expect(out).toMatchObject({
      event_id: 'e1',
      level: 'error',
      environment: 'production',
      release: 'abc1234',
      tags: { request_id: '42', runtime: 'node' },
      contexts: { runtime: { name: 'node' }, os: { name: 'Linux' }, trace: { trace_id: 't' } },
      sdkProcessingMetadata: { dynamicSamplingContext: { trace_id: 't' } },
    });
    expect(out.exception?.values?.[0]?.stacktrace?.frames?.[0]).toMatchObject({
      filename: '/app/dist/modules/auth/auth.service.js',
      function: 'AuthService.login',
      lineno: 41,
    });
    expect(out.exception?.values?.[0]?.value).toContain('Invalid token');
  });

  it('sends the request as method, URL without query values, query keys and two headers', () => {
    expect(out.request).toEqual({
      method: 'POST',
      url: 'https://api.serendeva.lk/api/v1/auth/login?next=[redacted]&token=[redacted]',
      query_string: 'next=[redacted]&token=[redacted]',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'serendeva-mobile/1.0' },
    });
  });

  it('reduces the user to the id', () => {
    expect(out.user).toEqual({ id: 'ckv1' });
  });

  it('drops a user without an id and every context, tag and field that is not listed', () => {
    const bare = scrubEvent({
      user: { email: 'a@b.lk' },
      tags: { customer: 'x' },
      contexts: { device: { name: 'h' } },
      extra: { a: 1 },
      server_name: 'h',
      somethingNew: 'password=hunter2',
    } as unknown as Event);
    expect(bare).toEqual({ tags: {}, contexts: {} });
  });

  it('accepts every shape of query_string the SDK uses', () => {
    const shapes: unknown[] = [
      'a=1&b=2',
      '?a=1&b=2',
      { a: '1', b: '2' },
      [
        ['a', '1'],
        ['b', '2'],
      ],
    ];
    for (const query_string of shapes) {
      const result = scrubEvent({ request: { query_string } } as unknown as Event);
      expect(result.request?.query_string).toBe('a=[redacted]&b=[redacted]');
    }
  });

  it('scrubs a transaction: span descriptions are cleaned and span data is dropped', () => {
    const tx = scrubEvent({
      type: 'transaction',
      transaction: 'GET /api/v1/users?email=a@b.lk',
      spans: [
        {
          span_id: 's1',
          trace_id: 't1',
          op: 'http.client',
          description: `GET ${SIGNED_URL}`,
          data: { 'http.query': 'X-Amz-Signature=sig', 'url.full': SIGNED_URL },
        },
      ],
    } as unknown as Event);
    const txJson = JSON.stringify(tx);
    expect(tx.type).toBe('transaction');
    expect(txJson).not.toMatch(/9f86d081|a@b\.lk|http\.query|url\.full/);
    expect(txJson).toContain('"op":"http.client"');
  });

  it('is idempotent and does not mutate its input', () => {
    const input = leakyEvent();
    const before = JSON.stringify(input);
    const once = scrubEvent(input);
    expect(JSON.stringify(input)).toBe(before);
    expect(scrubEvent(once)).toEqual(once);
  });

  it('copes with a circular object inside the event', () => {
    const cyclic: Record<string, unknown> = { note: 'hi' };
    cyclic.me = cyclic;
    const result = scrubEvent({
      exception: { values: [{ type: 'Error', value: 'x', mechanism: { data: cyclic } }] },
    } as unknown as Event);
    expect(() => JSON.stringify(result)).not.toThrow();
  });
});

describe('scrubEventOrDrop', () => {
  it('drops the event rather than sending it unscrubbed when scrubbing throws', () => {
    const hostile = {
      get message(): string {
        throw new Error('boom');
      },
    } as unknown as Event;
    expect(scrubEventOrDrop(hostile)).toBeNull();
  });
});
