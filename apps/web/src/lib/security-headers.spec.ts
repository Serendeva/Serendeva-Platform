import { describe, expect, it } from 'vitest';
import {
  STATIC_SECURITY_HEADERS,
  apiOriginFor,
  buildContentSecurityPolicy,
  createNonce,
} from './security-headers';

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name = '', ...values] = part.split(/\s+/);
        return [name, values] as const;
      }),
  );
}

const PRODUCTION = { nonce: 'abc123', apiOrigin: null, isDevelopment: false } as const;

describe('buildContentSecurityPolicy', () => {
  it('should allow only scripts carrying this response nonce, and what they load, in production', () => {
    const script = directives(buildContentSecurityPolicy(PRODUCTION)).get('script-src');

    expect(script).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
  });

  it('should never allow inline or eval scripts in production', () => {
    const script = directives(buildContentSecurityPolicy(PRODUCTION)).get('script-src');

    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it('should allow eval in development only, because React Refresh needs it', () => {
    const script = directives(
      buildContentSecurityPolicy({ ...PRODUCTION, isDevelopment: true }),
    ).get('script-src');

    expect(script).toContain("'unsafe-eval'");
  });

  it('should refuse framing, plugins, foreign base URLs and foreign form targets', () => {
    const policy = directives(buildContentSecurityPolicy(PRODUCTION));

    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'self'"]);
    expect(policy.get('form-action')).toEqual(["'self'"]);
    expect(policy.get('default-src')).toEqual(["'self'"]);
  });

  it('should load fonts from this origin only, since next/font is self-hosted', () => {
    expect(directives(buildContentSecurityPolicy(PRODUCTION)).get('font-src')).toEqual(["'self'"]);
  });

  it('should let the browser call the API when it lives on another origin', () => {
    const connect = directives(
      buildContentSecurityPolicy({ ...PRODUCTION, apiOrigin: 'http://localhost:3001' }),
    ).get('connect-src');

    expect(connect).toEqual(["'self'", 'http://localhost:3001']);
  });

  it('should keep the API on this origin only when it is served behind the same host', () => {
    expect(directives(buildContentSecurityPolicy(PRODUCTION)).get('connect-src')).toEqual([
      "'self'",
    ]);
  });
});

describe('apiOriginFor', () => {
  it('should reduce the configured API URL to its origin', () => {
    expect(apiOriginFor('http://localhost:3001/api/v1')).toBe('http://localhost:3001');
  });

  it('should give no extra origin for a same-host path such as /api/v1', () => {
    expect(apiOriginFor('/api/v1')).toBeNull();
  });

  it.each([undefined, '', 'not a url', 'javascript:alert(1)'])(
    'should give no extra origin for the unusable value %j',
    (value) => {
      expect(apiOriginFor(value)).toBeNull();
    },
  );
});

describe('createNonce', () => {
  it('should be base64 of 16 random bytes and differ per call', () => {
    const first = createNonce();
    const second = createNonce();

    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(first).not.toBe(second);
  });
});

describe('STATIC_SECURITY_HEADERS', () => {
  const byName = new Map(STATIC_SECURITY_HEADERS.map((header) => [header.key, header.value]));

  it('should send the header set SECURITY.md asks for', () => {
    expect(byName.get('X-Content-Type-Options')).toBe('nosniff');
    expect(byName.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(byName.get('X-Frame-Options')).toBe('DENY');
    expect(byName.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains');
  });

  it('should switch off browser features the portal never uses', () => {
    const permissions = byName.get('Permissions-Policy') ?? '';

    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) {
      expect(permissions).toContain(`${feature}=()`);
    }
  });
});
