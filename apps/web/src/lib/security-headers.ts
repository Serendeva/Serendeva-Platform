/**
 * Response security headers for the web app (BL-085, AGENTS/SECURITY.md §5.4).
 *
 * The Content-Security-Policy carries a fresh nonce per response, so it is set in `middleware.ts`;
 * Next.js reads the nonce from the request's CSP header and puts it on its own scripts. Everything
 * else is the same on every response and is set in `next.config.ts`.
 */

export interface ContentSecurityPolicyOptions {
  /** The nonce for this response, from {@link createNonce}. */
  readonly nonce: string;
  /**
   * Other origins the browser may call: the API when it is on another host, and Sentry's ingest host
   * when a DSN is set (BL-064). Nulls (a same-host API, no DSN) are skipped.
   */
  readonly connectOrigins: ReadonlyArray<string | null>;
  /**
   * Other origins images may come from: the object storage that signed catalog photo links point at
   * (BL-142). Nulls are skipped.
   */
  readonly imageOrigins?: ReadonlyArray<string | null>;
  /** `next dev` needs `eval` for React Refresh; a production build never gets it. */
  readonly isDevelopment: boolean;
}

/** Base64 of 16 random bytes: unguessable per response. Uses Web Crypto, so it runs in the Edge runtime. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * The http(s) origin of an absolute URL (the API URL, a Sentry DSN), or null for a same-host path or
 * an unusable value. A DSN's public key (`https://key@host/1`) is not part of its origin.
 */
export function httpOriginOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

function uniqueOrigins(origins: ReadonlyArray<string | null>): string[] {
  return [...new Set(origins.filter((origin): origin is string => origin !== null))];
}

export function buildContentSecurityPolicy(options: ContentSecurityPolicyOptions): string {
  const { nonce, connectOrigins, imageOrigins = [], isDevelopment } = options;
  const connectSources = ["'self'", ...uniqueOrigins(connectOrigins)];
  const imageSources = ["'self'", 'data:', 'blob:', ...uniqueOrigins(imageOrigins)];
  const scriptSources = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (isDevelopment) scriptSources.push("'unsafe-eval'");

  const directives: ReadonlyArray<readonly [string, readonly string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', scriptSources],
    // Inline style attributes are set by the Radix primitives (Dialog, Menu) and by Next's route
    // announcer; a nonce cannot cover an attribute, so styles stay 'unsafe-inline'. Scripts do not.
    ['style-src', ["'self'", "'unsafe-inline'"]],
    // blob: shows a photo chosen for upload before it is sent.
    ['img-src', imageSources],
    // next/font/local serves the two typefaces from this origin (src/app/fonts).
    ['font-src', ["'self'"]],
    ['connect-src', connectSources],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];

  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

export interface ResponseHeader {
  readonly key: string;
  readonly value: string;
}

/**
 * Headers that do not change per response. Strict-Transport-Security has no effect over plain http
 * (localhost); behind nginx the proxy sends its own copy and hides this one.
 */
export const STATIC_SECURITY_HEADERS: readonly ResponseHeader[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Older browsers ignore frame-ancestors; this refuses framing there too.
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];
