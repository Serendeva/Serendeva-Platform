# Web app: headers, CSP and Lighthouse (BL-085)

Measured on **2026-12-22** on a local production build (`pnpm turbo build --filter=@serendeva/web`, then
`next start`), on a Windows laptop. No server or domain exists yet (BL-063), so nothing here was measured
through nginx or TLS; re-run this page on the staging URL once it exists.

## Response headers

Every page (checked with `curl -I` on `/`, `/login` and `/dashboard`, and by `apps/web/e2e/security-headers.spec.ts`):

| Header | Value | Set in |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' <API origin> <Sentry ingest origin>; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` | `src/middleware.ts` (a new nonce per response) |
| `X-Content-Type-Options` | `nosniff` | `next.config.ts` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `next.config.ts` |
| `X-Frame-Options` | `DENY` | `next.config.ts` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()` | `next.config.ts` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | `next.config.ts` (no effect over plain http) |
| `X-Powered-By` | not sent | `poweredByHeader: false` |

Behind nginx (`docker/nginx/templates/default.conf.template`) the proxy hides the app's HSTS,
`X-Content-Type-Options` and `Referrer-Policy` and sends its own, so a client sees exactly one of each. The CI
`docker` job checks that with a self-signed certificate; it has not been seen on a real host.

### Why the policy looks like this

- **Scripts:** a nonce plus `'strict-dynamic'`. Next.js reads the nonce from the request's CSP header and puts it
  on the scripts it renders; nothing else inline can run. `'unsafe-eval'` is added only under `next dev` (React
  Refresh needs it). There was no inline theme script to hash: the theme is set on the server from a cookie
  (BL-083), so `layout.tsx` did not change.
- **Styles:** `'unsafe-inline'`. Radix (Dialog, Menu, Toast) and Next's route announcer set `style` attributes,
  and a nonce cannot cover an attribute. The risk of style injection is far lower than script injection.
- **Fonts:** `'self'` only; `next/font/local` serves both typefaces from this origin.
- **API calls:** `'self'`, plus the origin of `NEXT_PUBLIC_API_URL` when the API is on another host (the local
  default `http://localhost:3001`). `src/lib/api-url.ts` is the single definition the client and the policy share.
- **Enforced, not report-only.** The card suggested starting in report-only mode. The policy was checked
  enforcing from the start instead, on every page below, and nothing the portal needs was blocked, so no
  report-only stage was kept. The Playwright spec proves it blocks an injected inline handler.

### CSP violations

None, on: `/`, `/login`, `/register`, `/dashboard`, `/catalog`, `/analytics`, `/settings`, `/api-keys` (production
build), signing in and opening the dashboard (Playwright, API mocked), and the design gallery under `next dev`
with its Menu opened (Radix positioning styles allowed). The Playwright spec fails if any violation appears.

## Lighthouse

Lighthouse 12.8.2 CLI, Chrome 159 headless, **mobile** profile (simulated throttling), three runs per page,
median shown.

| Page | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| `/` (landing) | 92 (86, 93, 92) | 100 | 96 | 100 | 1.5 s | 3.2 s | 70 ms | 0 |
| `/login` | 92 (91, 92, 93) | 100 | 96 | 100 | 1.5 s | 2.9 s | 190 ms | 0 |

Before Sentry, nothing scored under 90 (with Sentry, see below). What costs points, and the fix for each:

| Finding | Pages | Fix | State |
|---|---|---|---|
| `/favicon.ico` returns 404, logged as a console error (the only Best Practices deduction) | both | Add `src/app/icon.svg` (and `favicon.ico`) from the brand mark | **Deferred:** needs the icon from design; not invented here |
| LCP 2.9 to 3.2 s on a throttled mobile profile; on `/` the LCP element is the hero image | both | On `/`, mark the hero `<Image>` `priority` and lower its quality; check the `sizes` hint (Lighthouse estimates 23 KiB to save) | Deferred: landing-page work is outside this card |
| Two render-blocking CSS files (about 300 ms and 150 ms) | `/` | Next inlines critical CSS only with an experimental flag; leave as is | Accepted |
| Back/forward cache is off: pages are `Cache-Control: no-store` | both | Every page is rendered per request (the theme cookie, and now the per-response nonce), so this is expected | Accepted |

### With Sentry (BL-064, 2026-12-22)

The same runs on the build with `@sentry/nextjs` and a DSN set (`feature/SEV-180-web-sentry`):

| Page | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| `/` (landing) | 87 (84, 87, 88) | 100 | 96 | 100 | 1.5 s | 3.7 s | 151 ms | 0 |
| `/login` | 85 (87, 84, 85) | 100 | 96 | 100 | 1.5 s | 3.3 s | 312 ms | 0 |

The SDK adds about 33 kB to the JavaScript every page loads (103 kB to 136 kB, after tree-shaking tracing and debug code) and starts before the page is interactive, which roughly doubles Total Blocking Time on the throttled profile. Performance drops under 90. It starts early on purpose, so errors during hydration are caught. If the score matters more, the client can load Sentry after the page is idle (a dynamic `import()` in `src/instrumentation-client.ts`), at the cost of missing errors thrown before then. That is a decision for the team, not made here.

How to repeat (no dependency is added to the repository):

```
pnpm turbo build --filter=@serendeva/web
pnpm --filter @serendeva/web exec next start -p 3000
pnpm dlx lighthouse@12.8.2 http://127.0.0.1:3000/ --only-categories=performance,accessibility,best-practices,seo --chrome-flags="--headless=new"
```

## Not verified

- Headers through nginx and TLS on a real host (no server, BL-063). The nginx template change is checked only by
  the CI `docker` job; Docker was not running on the machine used here.
- Safari and Firefox: the policy was exercised in Chromium only.
