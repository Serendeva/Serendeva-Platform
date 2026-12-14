# Security review against SECURITY.md: paper pass (2026-11-14)

Scope: `AGENTS/SECURITY.md` sections 2 to 7, checked against the code on `develop` (commit at the time of writing) and the tests already in the repo. It builds on `docs/SECURITY_AUDIT_2026-10.md` and does not repeat its IDOR, log and response-isolation tests. **The checklist and findings are a paper pass** (2026-11-14); the runtime pass on the local rig (2026-12-14) is in the last two sections. Nothing here was run against a deployed service, a device or the real providers. BL-066 stays open until the items marked "needs a server" below have been checked on staging.

Legend: **Code** = read in the source this pass; **Test** = a repo test covers it (named in the October audit or here); **Open** = a gap; **Deploy** = cannot be judged until a server exists.

## Checklist

| SECURITY.md | Claim | Result | Evidence |
|---|---|---|---|
| 2.1 | Signing secrets: production refuses weak, shared or default secrets | Code | `apps/api/src/config/jwt.config.ts` (32 characters minimum, must differ, not the dev default) |
| 2.1 | Refresh rotation with family reuse detection | Code | `auth/services/token.service.ts` (a revoked token presented again revokes the whole family) |
| 2.2 | Argon2id, 64 MB, 3 passes, 4 lanes | Code | `auth/services/password.service.ts` |
| 2.4 | Rate limits on auth and account-flow routes (5/min, 3/hour resend, 5/hour change) | Code | `@Throttle` values in `auth.controller.ts`, matching the table |
| 2.4 | Email links never reach a log in production | Code + Deploy | Resend adapter and fail-at-start config (October audit, finding 4); needs a real key and a received mail |
| 3.3 | Every route guarded or on a reviewed public list | Test | `test/route-inventory.e2e-spec.ts` |
| 3.2 | RBAC matrix enforced | Test + Checked on the rig | `RolesGuard` is on the vendor controllers (BL-056, BL-057) and the route inventory test pins `@Roles`; on the rig a consumer account got only `403` on four vendor operations. Analytics, admin and size routes are not built (BL-067) |
| 4.2 | Body metrics never in logs, responses, jobs, push | Test | `test/data-isolation.e2e-spec.ts` |
| 4.2 | k-anonymity floor for vendor aggregates | Not built | no analytics code exists; tracked in BL-067 |
| 4.3 | Sensitive fields encrypted (OAuth tokens, AES-256-GCM) | Code | `calendar/integrations/token-cipher.ts` |
| 4.3 | "TLS 1.3 enforced" | Differs | nginx allows TLS 1.2 and 1.3 (`docker/nginx/templates/default.conf.template:54`); see finding 3 |
| 4.4 | Sentry receives no consumer data | Test | `sentry-scrub` allow-list (PR for BL-028); Sentry project setting "Prevent Storing of IP Addresses" is a Deploy item |
| 5.1 | Helmet, strict CORS origin list | Code | `main.ts` (`helmet()` with defaults); `config/cors.config.ts`; `docker-compose.prod.yml` requires `WEB_ORIGIN` |
| 5.1 | `forbidNonWhitelisted` rejects unknown keys | Differs | validation is `ZodValidationPipe` (`app.module.ts`), not class-validator; October finding 7 stands |
| 5.2 | Per-route limits (uploads 10/min, AI 20/min, default 100/min) | Test + Code + Checked on the rig | route inventory test; `@Throttle` values on wardrobe, avatar and outfit controllers; on the rig the sixth sign-in in a minute answered `429` with `Retry-After: 60`, and the counters are `rl:*` keys in Redis |
| 5.3 | Uploads: 10 MB cap, magic bytes, re-encode | Code | `storage/image-sanitizer.ts`, controllers' `MAX_UPLOAD_BYTES` |
| 5.3 | Web refresh cookie is CSRF-defended | Test | `RefreshCsrfGuard` (route inventory test checks it is present) |
| 5.4 | Header set (HSTS 1 year, X-Frame-Options DENY, CSP) | Differs; Checked on the rig (Helmet only) | measured on the rig API (no nginx there): `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Frame-Options: SAMEORIGIN`, a Helmet default `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. nginx adds HSTS `max-age=15552000` without `includeSubDomains`: which one a client sees needs a server; see finding 3 |
| 5.4b | Push token handling | Test | `push-tokens` tests; known limits already documented |
| 5.5 | WebSocket: auth in handshake only, rooms, no inbound events, 5 per user | Test | `realtime` tests |
| 6.2 | Worker callback signed, timestamped, body-capped, constant-time compare | Code | `jobs/guards/internal-callback.guard.ts` (5 minute skew, 1 MB cap, `timingSafeEqual`) |
| 6.2 | Callback secret is strong | Code + Test | production now refuses a secret under 32 characters (finding 2); on the rig a callback with no signature or a wrong one answers `403` |
| 6.2 | Callback not in public docs | Test | route inventory test |
| 6.2 | Worker has no DB access | Code (AI repo) | `AGENTS/SECURITY.md` in `serendeva-ai`; no database client in `requirements.txt` |
| 6.2 | Worker R2 credential scoped to `users/`, `vendors/`, `tmp/` | Deploy | BL-048: needs the scoped token |
| 6.1 | Firewall, SSH key-only, private Redis and Postgres | Deploy | BL-063 |
| 6.3 | No `.env` committed | Code | `git ls-files` shows only `*.example` |
| 6.4 | `pnpm audit` in CI, Dependabot or Renovate | Code + Checked on the rig | weekly workflow and `dependabot.yml` exist since BL-139 and run only from `main`; `pnpm audit --prod` on 2026-12-14 lists no critical advisory (see below). Deploys are not blocked on a critical finding yet |
| 7 | Consent, export, deletion | Test | October audit and the data-lifecycle tests |

## Findings

| # | Severity | Finding | Suggested fix |
|---|---|---|---|
| 1 | Medium | **No dependency scanning.** SECURITY.md 6.4 promises `pnpm audit` in CI that blocks deploys on critical issues, plus Dependabot or Renovate. `.github/workflows/` has no audit step and `.github/` has no `dependabot.yml` or `renovate.json`. A vulnerable dependency would ship unnoticed. | Add a small scheduled workflow (weekly, so it costs few CI minutes) running `pnpm audit --prod --audit-level=high`, and a `dependabot.yml` for npm and GitHub Actions. Needs your go-ahead (CI minutes, update PR volume). |
| 2 | Low | **Fixed 2026-12-14.** **The callback secret has no minimum length.** `INTERNAL_SERVICE_SECRET` only has to be non-empty (`requireConfig`), unlike the JWT secrets (32 characters, production only). It is the sole control on a state-changing route, and a short secret is brute-forceable offline from one captured signature. | Done: `InternalCallbackGuard` fails at start in production below 32 characters, like the JWT secrets; four tests, seen failing before the change. The server's existing secret must be at least 32 characters when it is deployed. |
| 3 | Info (docs) | **SECURITY.md describes headers and TLS more strictly than the code.** TLS: nginx allows 1.2 and 1.3, the text says 1.3. Headers: HSTS is 180 days without `includeSubDomains` (text: one year with it); X-Frame-Options and CSP are `helmet()` defaults, not the listed values; validation is Zod, not class-validator. For a JSON API most of this is low risk. | Either set the stated values (nginx HSTS, `helmet` options) or change the text to what is true. Decision for the lead. |
| 4 | Carried over | `/docs` (Swagger UI) is served in production (October finding 5; **decision pending**, see "Runtime pass"); RBAC is unenforced until the first vendor or admin route (finding 6); calendar events and garment bodies strip unknown keys instead of rejecting them (finding 7); access tokens stay valid up to 15 minutes after a password change. | As in the October audit. |

No new authorization or data-isolation hole was found in this pass.

**Update 2026-11-30 (BL-139):** finding 1 is addressed on paper: a weekly `pnpm audit` workflow and a `dependabot.yml` now exist and, once promoted to `main`, run. The first scan answered the open question below: `pnpm audit --prod` does return (it took 41 minutes), and it reports 5 critical and 77 high advisories in production dependencies. Triage, accepted advisories and follow-ups: `docs/DEPENDENCY_AUDIT.md`. Not closed: SECURITY.md 6.4 also promises that deploys are blocked on critical findings, which the weekly run does not do.

## Runtime pass on the local rig (2026-12-14)

Run on this workstation against the local rig (`pnpm rig:up`, `NODE_ENV=staging`, five services healthy), `develop` at `c4a8878` after #260 and #261 merged. The rig has no nginx, no TLS and no real provider, so everything that needs those stays in the next section. Nothing here was run against a deployed host.

| Check | Command | Result |
|---|---|---|
| Secrets in git history | `pnpm qa:secrets` | 739 commits scanned, no leaks, exit 0. The first run in this worktree scanned **0 commits** and still exited 0 (a worktree's `.git` points outside the container), so the script was fixed to mount it and to fail a whole-history scan that reads nothing; a planted fake token still makes it exit 1 |
| API fuzz as a consumer | `pnpm qa:api-fuzz` | 64 of 68 operations, 4,129 generated cases, no 5xx, exit 0 (seed 20261208). Four vendor operations answered only `403` |
| API fuzz as a vendor admin | `pnpm qa:api-fuzz 30 vendor` | same size, no 5xx, exit 0. The four vendor operations are now reached. The fuzz still does not judge 4xx answers, and 23 throttled operations mostly answered `429` |
| End-to-end smoke | `pnpm rig:smoke` | PASS, including a result that names another account's file (job failed, file untouched) |
| Credential policies of the two buckets | `pnpm rig:test-storage` | 7 of 7 |
| Dependency advisories | `pnpm audit --prod` | The summary says 15 low, 58 moderate, 75 high and 1 critical; the advisories it lists are 15 low, 56 moderate, 74 high and **no critical** (the "1 critical" is the accepted `shell-quote`, `GHSA-pqg4-j6r4-53mv`). `--audit-level critical` exits 0. Triage stays in `docs/DEPENDENCY_AUDIT.md` |
| Response headers | `curl -I` on `/health` and an API route | Helmet's set (see checklist 5.4). The two differences from `SECURITY.md` are `X-Frame-Options: SAMEORIGIN` (text: DENY) and no pinned CSP of our own |
| Rate limiting through Redis | six sign-ins in a minute | the sixth answered `429`, `Retry-After: 60`; 12 `rl:*` counter keys in the rig's Redis, so the limiter is not the in-memory one |
| Worker callback | `POST /internal/jobs/:id/callback` | no signature: `403`; wrong signature: `403 Signature mismatch`; a correctly signed result is accepted (the smoke) |
| Swagger | `GET /docs`, `GET /docs-json` | both `200`; 44 paths and 29 schemas listed; the internal callback is not listed |

Not checked by the fuzz or the commands above: the new 32-character secret rule was checked by unit tests only (the rig runs `NODE_ENV=staging`, which does not apply it).

### Decision pending: Swagger (`/docs`) in production

`main.ts` mounts Swagger UI at `/docs` and the OpenAPI document at `/docs-json` with no condition, so a production host serves both. This is the October audit's finding 5 and needs the lead's decision. Facts for it:

- The repository and `docs/API_REFERENCE.md` are public, so the route list and the request shapes are already public. The document adds convenience for an attacker (every route and field in one file, and a "Try it out" button), not new knowledge.
- `qa:api-fuzz` reads `/docs-json` from the rig. The rig is `NODE_ENV=staging`, so disabling Swagger only when `NODE_ENV === 'production'` keeps the fuzz working.
- `AGENTS/API_DESIGN.md` says the UI is at `/api/docs`; the code serves `/docs`.

## Needs a server, an account or another card (not checked)

| Item | Why it cannot be checked on the rig | Where it goes |
|---|---|---|
| Real headers through nginx, TLS version and certificate chain, which HSTS a client sees | the rig has no nginx or TLS | BL-063, then BL-068 |
| Firewall, SSH configuration, Postgres and Redis exposure, disk encryption, backups, restore drill | need the real hosts | BL-063, BL-068 |
| R2 bucket policy and the worker's scoped token | the rig's S3 server mirrors the policy split (7 of 7 above), but only real R2 shows the token scoping | BL-048, BL-140 owner steps |
| Resend delivery, Google sign-in and calendar OAuth, Expo push delivery, a real device, Sentry project settings | need real accounts, keys or a device | owner steps |
| Real rate limiting through nginx in front of Redis | the nginx layer is missing; the Redis limiter itself was checked above | BL-063 |
| Vendor, analytics and size responses (data isolation, k-anonymity) | the analytics and size modules are not built; vendor responses are covered by `data-isolation.e2e-spec.ts` | BL-067 |
| Web (Next.js) and mobile client code | out of scope for this review | BL-085, BL-081 |
