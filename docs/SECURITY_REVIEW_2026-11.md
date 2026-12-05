# Security review against SECURITY.md: paper pass (2026-11-14)

Scope: `AGENTS/SECURITY.md` sections 2 to 7, checked against the code on `develop` (commit at the time of writing) and the tests already in the repo. It builds on `docs/SECURITY_AUDIT_2026-10.md` and does not repeat its IDOR, log and response-isolation tests. **This is a paper pass.** Nothing here was run against a deployed service, a device or the real providers. BL-066 stays open until the "Needs a running system" items below have been checked on staging.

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
| 3.2 | RBAC matrix enforced | Open (accepted) | `RolesGuard` used nowhere; vendor, analytics, admin, size are stubs |
| 4.2 | Body metrics never in logs, responses, jobs, push | Test | `test/data-isolation.e2e-spec.ts` |
| 4.2 | k-anonymity floor for vendor aggregates | Open (not built) | no analytics code exists; BL-067 |
| 4.3 | Sensitive fields encrypted (OAuth tokens, AES-256-GCM) | Code | `calendar/integrations/token-cipher.ts` |
| 4.3 | "TLS 1.3 enforced" | Differs | nginx allows TLS 1.2 and 1.3 (`docker/nginx/templates/default.conf.template:54`); see finding 3 |
| 4.4 | Sentry receives no consumer data | Test | `sentry-scrub` allow-list (PR for BL-028); Sentry project setting "Prevent Storing of IP Addresses" is a Deploy item |
| 5.1 | Helmet, strict CORS origin list | Code | `main.ts` (`helmet()` with defaults); `config/cors.config.ts`; `docker-compose.prod.yml` requires `WEB_ORIGIN` |
| 5.1 | `forbidNonWhitelisted` rejects unknown keys | Differs | validation is `ZodValidationPipe` (`app.module.ts`), not class-validator; October finding 7 stands |
| 5.2 | Per-route limits (uploads 10/min, AI 20/min, default 100/min) | Test + Code | route inventory test; `@Throttle` values on wardrobe, avatar and outfit controllers |
| 5.3 | Uploads: 10 MB cap, magic bytes, re-encode | Code | `storage/image-sanitizer.ts`, controllers' `MAX_UPLOAD_BYTES` |
| 5.3 | Web refresh cookie is CSRF-defended | Test | `RefreshCsrfGuard` (route inventory test checks it is present) |
| 5.4 | Header set (HSTS 1 year, X-Frame-Options DENY, CSP) | Differs | headers come from `helmet()` defaults plus nginx (HSTS `max-age=15552000`, no `includeSubDomains`); see finding 3 |
| 5.4b | Push token handling | Test | `push-tokens` tests; known limits already documented |
| 5.5 | WebSocket: auth in handshake only, rooms, no inbound events, 5 per user | Test | `realtime` tests |
| 6.2 | Worker callback signed, timestamped, body-capped, constant-time compare | Code | `jobs/guards/internal-callback.guard.ts` (5 minute skew, 1 MB cap, `timingSafeEqual`) |
| 6.2 | Callback secret is strong | Open | only "not empty" is enforced; see finding 2 |
| 6.2 | Callback not in public docs | Test | route inventory test |
| 6.2 | Worker has no DB access | Code (AI repo) | `AGENTS/SECURITY.md` in `serendeva-ai`; no database client in `requirements.txt` |
| 6.2 | Worker R2 credential scoped to `users/`, `vendors/`, `tmp/` | Deploy | BL-048: needs the scoped token |
| 6.1 | Firewall, SSH key-only, private Redis and Postgres | Deploy | BL-063 |
| 6.3 | No `.env` committed | Code | `git ls-files` shows only `*.example` |
| 6.4 | `pnpm audit` in CI, Dependabot or Renovate | **Open** | neither exists; see finding 1 |
| 7 | Consent, export, deletion | Test | October audit and the data-lifecycle tests |

## Findings

| # | Severity | Finding | Suggested fix |
|---|---|---|---|
| 1 | Medium | **No dependency scanning.** SECURITY.md 6.4 promises `pnpm audit` in CI that blocks deploys on critical issues, plus Dependabot or Renovate. `.github/workflows/` has no audit step and `.github/` has no `dependabot.yml` or `renovate.json`. A vulnerable dependency would ship unnoticed. | Add a small scheduled workflow (weekly, so it costs few CI minutes) running `pnpm audit --prod --audit-level=high`, and a `dependabot.yml` for npm and GitHub Actions. Needs your go-ahead (CI minutes, update PR volume). |
| 2 | Low | **The callback secret has no minimum length.** `INTERNAL_SERVICE_SECRET` only has to be non-empty (`requireConfig`), unlike the JWT secrets (32 characters, production only). It is the sole control on a state-changing route, and a short secret is brute-forceable offline from one captured signature. | Apply the same production check as `jwt.config.ts` (32 characters), with a test written first. Small change. |
| 3 | Info (docs) | **SECURITY.md describes headers and TLS more strictly than the code.** TLS: nginx allows 1.2 and 1.3, the text says 1.3. Headers: HSTS is 180 days without `includeSubDomains` (text: one year with it); X-Frame-Options and CSP are `helmet()` defaults, not the listed values; validation is Zod, not class-validator. For a JSON API most of this is low risk. | Either set the stated values (nginx HSTS, `helmet` options) or change the text to what is true. Decision for the lead. |
| 4 | Carried over | `/docs` (Swagger UI) is served in production (October finding 5); RBAC is unenforced until the first vendor or admin route (finding 6); calendar events and garment bodies strip unknown keys instead of rejecting them (finding 7); access tokens stay valid up to 15 minutes after a password change. | As in the October audit. |

No new authorization or data-isolation hole was found in this pass.

**Update 2026-11-30 (BL-139):** finding 1 is addressed on paper: a weekly `pnpm audit` workflow and a `dependabot.yml` now exist and, once promoted to `main`, run. The first scan answered the open question below: `pnpm audit --prod` does return (it took 41 minutes), and it reports 5 critical and 77 high advisories in production dependencies. Triage, accepted advisories and follow-ups: `docs/DEPENDENCY_AUDIT.md`. Not closed: SECURITY.md 6.4 also promises that deploys are blocked on critical findings, which the weekly run does not do.

## Needs a running system (not checked)

- `pnpm audit` itself: it was started for this review and returned nothing within 100 seconds (no registry answer from the review machine), so **the dependency vulnerability state is unknown**.
- Real response headers (nginx plus Helmet together), the TLS configuration and the certificate chain; a real CSP is only meaningful for the web app, which was out of scope.
- Firewall, SSH configuration, Postgres and Redis exposure, disk encryption, R2 bucket policy and the worker's scoped credential, backups and the restore drill (BL-063, BL-048, BL-068).
- Resend delivery, Google sign-in and calendar OAuth, Expo push delivery, a real device, and the Sentry project settings.
- Real rate limiting through nginx and Redis: tests use the in-memory limiter and metadata.
- Web (Next.js) and mobile client code: out of scope for this pass.
- Vendor, analytics and size responses (BL-067): the modules do not exist yet.
