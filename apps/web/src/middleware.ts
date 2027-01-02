import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { API_URL } from '@/lib/api-url';
import { buildContentSecurityPolicy, createNonce, httpOriginOf } from '@/lib/security-headers';
import { SENTRY_DSN } from '@/lib/sentry/sentry-options';

const CSP_HEADER = 'Content-Security-Policy';

/** Where signed photo links point: the API's `R2_ENDPOINT`. Inlined at build time. */
const STORAGE_URL = process.env.NEXT_PUBLIC_STORAGE_URL;

/**
 * A Content-Security-Policy with a fresh nonce on every page (BL-085). Next.js reads the nonce from
 * the request's CSP header and adds it to the scripts it renders, so the policy can refuse every
 * other inline script. The static headers are in next.config.ts.
 */
export function middleware(request: NextRequest): NextResponse {
  const policy = buildContentSecurityPolicy({
    nonce: createNonce(),
    connectOrigins: [httpOriginOf(API_URL), httpOriginOf(SENTRY_DSN)],
    imageOrigins: [httpOriginOf(STORAGE_URL)],
    isDevelopment: process.env.NODE_ENV === 'development',
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(CSP_HEADER, policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CSP_HEADER, policy);
  return response;
}

export const config = {
  // Pages only: built assets, optimised images and router prefetches carry no inline script.
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|woff2)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
