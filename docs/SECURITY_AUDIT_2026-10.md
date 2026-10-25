# Security audit: authorization, data isolation, API e2e (2026-10-23)

Scope: the NestJS API (`apps/api`) against `AGENTS/SECURITY.md`, `DATA_LIFECYCLE.md` and `docs/API_REFERENCE.md`. Method: code reading plus tests that fail when the property breaks (each new rule was seen failing: a planted bug, or the unfixed code). Everything below is evidenced by a test unless it says otherwise.

## What the tests prove

| Property | Test |
|---|---|
| Every route is behind `JwtAuthGuard` or in a reviewed public allow-list (with reason; a stale entry also fails). The allow-list's substitute guards (`RefreshCsrfGuard`, `InternalCallbackGuard`) are present. The set of routes equals `docs/API_REFERENCE.md`. A real request without a token (and with a junk token) gets `401` on every protected route. | `test/route-inventory.e2e-spec.ts` |
| Forged tokens are refused: `alg: none`, wrong secret, refresh-typed, untyped, expired, unknown account. | same |
| No route opts out of the throttler; every route has its own `@Throttle` or is in a reviewed default-100/min list. | same |
| `@Roles` without `RolesGuard` fails (no route uses `@Roles` today). | same |
| The worker callback is not in the public OpenAPI document. | same |
| User B using user A's id gets the same status, code, message and shape as for an unknown id, changes nothing of A's, and A is still served (20 route cases, incl. the oracles: Google-synced event `409`, off-day schedule `400`). Lists never contain A's rows. | `test/idor-sweep.e2e-spec.ts` |
| Body metrics, passwords, tokens, push tokens, stored Google tokens, the OAuth `code`/`state` never appear in a log line (incl. rejected writes and a failing database call). | `test/data-isolation.e2e-spec.ts` |
| No response carries a credential key (case-insensitive, any depth) or a stored secret value (password hash, refresh-token hashes, push token, encrypted Google tokens) on over 20 responses; auth routes may return only their own session tokens. Reusable: `test/support/secrets.ts`. | same |
| The `avatar:generate` payload is exactly the documented fields; no other job payload or result holds a measurement; the Socket.io push and the push notification carry no measurement and no storage key. | same |
| Server-owned fields (owner, status, counters, provenance, consent time, Google id) sent by a client are refused or ignored and never stored; `page`/`pageSize` abuse is a `400` or an empty page, never a `500`; body-metric ranges; Google disconnect removes only the caller's connection and imports. | `test/input-limits.e2e-spec.ts` |

## Coverage map (route to test)

Already covered before this audit, kept: wardrobe list scoping (`wardrobe-insights`), outfits get/delete/create with a foreign garment (`outfit`), save/wear (`outfit-save-wear`), daily suggestions (`outfit-recommend`), try-on with a foreign outfit (`avatar-try-on`), calendar events get/patch/delete (`calendar`), schedule create/delete (`schedule`), `GET /jobs[/:id]` (`jobs`), push-token delete (`push-tokens`), data export (`data-export`), preferences (`preferences`), body metrics (`user`), WebSocket rooms (`realtime`), account deletion and purge (`user`, `user-purge`, `data-export`).
New: wardrobe `GET/PATCH/DELETE /garments/:id` and `/3d` (had no e2e cross-user test), `GET /calendar/events/:id/outfits`, Google sync status/disconnect, `GET/DELETE /avatar`, the identical-response comparison and the check-order oracles for all of the above, and every list endpoint with a second user.
Self-only routes (no id, scoped by the token): consent, profile, body metrics, preferences, data export, avatar. Vendor, analytics, admin and size are empty module stubs: no route exists, nothing to test (recorded by the inventory test, which fails the day one appears without being reviewed).

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Low | The Google consent redirect (`GET /calendar/sync/google/callback?code=...&state=...`) was logged with its single-use authorization code and the signed state, in `req.url` and `req.query`. | Fixed: URL credential parameters are redacted (`config/http-logger.config.ts`). |
| 2 | Low | A 5xx caused by a Prisma client error logged the error message, which quotes the whole call including `data` (body measurements on `PUT /users/me/body-metrics`). Needs a malformed query, which validation prevents today. | Fixed: `stackForLog` keeps class, code and frames, drops the message (`all-exceptions.filter.ts`). Background handlers that log `String(err)` are not covered (they handle ids only). |
| 3 | Info | The internal worker callback was listed in `/docs` (Swagger), contradicting `SECURITY.md` §6.2. | Fixed: `@ApiExcludeController()`. |
| 4 | **High until fixed (known)** | `LoggerEmailService` is the only `EMAIL_SERVICE`: it writes verification and password-reset links, tokens included, to the log, and sends nothing. Anyone who can read production logs can verify or take over an account that asked for a reset. | **Fixed in code 2026-10-25** (`feature/SEV-0-resend-email-adapter`): `ResendEmailService` sends the mails and `parseEmailConfig` refuses to start in production without `RESEND_API_KEY` and `EMAIL_FROM`, so production can no longer fall back to the log. **Stays open until** the key and a verified sender domain are set on the server and a real verification mail has been received. |
| 5 | Info | `/docs` (Swagger UI) is served unconditionally, production included. | Open, decision for the lead (disable or protect it in production). |
| 6 | Info | RBAC (`SECURITY.md` §3.2) is unenforced: `RolesGuard` is applied nowhere and no route has `@Roles`, because the B2B modules are stubs. | Accepted until the first vendor/admin route; the inventory test fails if `@Roles` appears without `RolesGuard`. |
| 7 | Low (docs) | `API_REFERENCE.md` says most bodies reject unknown keys; calendar events and garment `PATCH`/`POST` strip them (`2xx`, nothing stored). Safe, but the text is inaccurate. | Open (docs). |

No cross-user (IDOR) hole was found: every id lookup is scoped by `userId` and returns the same not-found answer.

## Not checked / limits

- Sentry is not on this branch (no event scrubbing to test). Nginx/Cloudflare headers, CSP and HSTS are set outside the app (Helmet is installed in `main.ts` only, so no e2e test boots it); R2 bucket policy and scoped worker credentials, DB disk encryption and backups are infrastructure.
- Rate limiting is asserted by metadata and one response header; the e2e suite uses the in-memory limiter (the Redis limiter has its own test). Login brute-force backoff was not re-run here.
- The real Google OAuth exchange, real push delivery through Expo and real devices were not exercised.
- Access tokens stay valid up to 15 minutes after a password change or reset (already documented in `SECURITY.md` §2.4).
- Web (Next.js) and mobile were out of scope.
