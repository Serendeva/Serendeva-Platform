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
  /** The API origin when the browser calls it on another origin; null when it is served on this host. */
  readonly apiOrigin: string | null;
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

/** The origin of the configured API URL, or null when it is a same-host path or unusable. */
export function apiOriginFor(apiUrl: string | undefined): string | null {
  if (!apiUrl) return null;
  try {
    const url = new URL(apiUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

export function buildContentSecurityPolicy(options: ContentSecurityPolicyOptions): string {
  const { nonce, apiOrigin, isDevelopment } = options;
  const scriptSources = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (isDevelopment) scriptSources.push("'unsafe-eval'");

  const directives: ReadonlyArray<readonly [string, readonly string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', scriptSources],
    // Inline style attributes are set by the Radix primitives (Dialog, Menu) and by Next's route
    // announcer; a nonce cannot cover an attribute, so styles stay 'unsafe-inline'. Scripts do not.
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:']],
    // next/font/local serves the two typefaces from this origin (src/app/fonts).
    ['font-src', ["'self'"]],
    ['connect-src', apiOrigin ? ["'self'", apiOrigin] : ["'self'"]],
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
