# Séréndeva Platform — Team Workload Breakdown

> Scope: **`serendeva-platform`** repo only (NestJS API, Next.js web, Expo mobile, shared packages). `serendeva-ai` (worker + FIM) is a separate repo, led by Chamath — only its contract touch-points are tracked here.
>
> Baseline: `PROGRESS.md`. **This document was re-planned on 2026-10-18** (replaces the original 16-week plan, which slipped: `user`, `outfit`, `notification`, `admin` never started). Full rationale, gap list and risks: `docs/superpowers/plans/2026-10-18-production-readiness-plan.md`.

**Last updated:** 2026-10-18 · **Release candidate:** 2026-12-11 (buffer to ~12-15) · **Window:** 8 weeks, W1 = week of 2026-10-19

---

## 1. Scope (confirmed 2026-10-18)

- **Stage 1 consumer MVP** to production quality (deploy, monitoring, backups, tests, security review).
- **Audience split (2026-11-14):** general users use the mobile app only. The web app is the marketing/branding site and the vendor portal (vendors only); it has no consumer features.
- **B2B portal — best-effort vertical slice** (`vendor` catalog + API keys, rule-based `size`, k=20 `analytics`, web dashboard on real data).
- **Native AR in the final demo** — Android (ARCore) primary; iOS (ARKit) via Chamath's Mac, Dimath is fallback.
- Out: payments/subscriptions, full `admin` (reduced to Bull Board + deactivate-user).

## 2. Roster

| Person | Primary role | Owns |
|---|---|---|
| **Dimath** | Repo lead, release lead, critical-path backend, Android AR | `user` core, `/avatar/try-on`, platform jobs (deletion/retention), Redis throttler, consent guard, deploy + Sentry + backups, security review, Android ARCore module, contract PRs |
| **Chamath** | Leads `serendeva-ai` (separate repo) + iOS AR | Worker (`garment:process`, `avatar:generate`, `avatar:render-try-on`, `outfit:recommend`, **`catalog:process`**), staging worker, round-trip tests, iOS ARKit module. Has the Mac |
| **Malan** | Mobile lead | All `apps/mobile` RN screens: profile, try-on, outfits, notifications, AR screen, size display, Sentry, Maestro E2E, store/EAS builds |
| **Umaya** | Leaf backend | Resend email adapter, `notification` (WS + push), `outfit`, `size`, data-isolation audit, deletion endpoint |
| **Dilma** | Web + B2B backend slice | Web hardening/a11y, `vendor`, `analytics`, web dashboard wiring, Playwright E2E, reduced `admin` |

**Critical-path owners:** Dimath, Malan, Chamath only. Umaya/Dilma own *leaf* work others can mock around (see §5).

## 3. Dependency order

`user` (Dimath, W1) → unblocks mobile profile, consent, deletion, size. Contract PR (types + API stubs for `user`/`outfit`/`notification`/`vendor`, W1) → unblocks mobile/web against mocks. Worker staging (Chamath, W2–4) → unblocks round-trip (W5). Android AR bridge API frozen (Dimath, W5) → unblocks Malan's AR screen. Everything else is leaf.

## 4. 8-Week Schedule

| Week | Dimath | Chamath | Malan | Umaya | Dilma |
|---|---|---|---|---|---|
| **W1** (10-19) | Hygiene (delete stray file, commit scripts, branch protection); **contract PR** w/ Malan; **`user` core**; start try-on; AR spike (ARCore GLB on plane) | Worker reads `envelope.data`; v1.1.0 schemas; confirm Apple account | Verify EAS dev-client on Android + iPhone; contract PR; Profile vs mocks | Resend adapter + templates; review `user` PR | Web hardening (verify/reset pages, responsive); NestJS pairing w/ Dimath |
| **W2** (10-26) · **M1** | Redis throttler + Idempotency-Key; `ConsentGuard`; try-on endpoint; AR body-anchor prototype | Worker staging build; `catalog:process` | Try-on screen; notification wiring (polling) | `DELETE /users/me`; start `notification` | `vendor` module start (registration/roles, catalog CRUD) |
| **W3** (11-02) | Platform jobs (`user:purge`, `assets:sweep-orphans`, `jobs:prune`); contract bump for `catalog`/`size`/`analytics` | Staging worker live; `catalog:process` done | Outfits screen vs mock server | `notification` gateway + push registry; start `outfit` | `vendor` catalog upload + API keys |
| **W4** (11-09) · **Gate 1** | Deploy pipeline + nginx TLS/WS + prod compose; Sentry/backups. **Gate 1: AR demo on device? iOS AR owner decided; outfit/vendor PR present?** | **iOS ARKit** module start; round-trip prep | Notifications live; Outfits wired as `outfit` lands | **`outfit` PR open (hard deadline)** | `vendor` PR open; `analytics` start |
| **W5** (11-16) | Round-trip w/ Chamath; AR 60 FPS + LOD; **freeze AR bridge API** | **Round-trip (G11)**; ARKit module cont. | AR screen vs bridge API | `outfit` finish | `analytics` (k=20) + dashboard wiring |
| **W6** (11-23) · **Gate 2** | Security review; load/queue test | ARKit on device | **Mobile feature freeze**; Sentry, a11y, states | `size` rule-based | Dashboard/analytics/api-keys real; **web freeze**; Bull Board |
| **W7** (11-30) | Own-module tests; release gate prep | Worker hardening (retries/DLQ/latency) | Maestro E2E; EAS prod builds | Tests + **data-isolation audit** | Playwright E2E; UX/a11y QA |
| **W8** (12-07) · **RC 12-11** | Restore drill, RC tag, go/no-go | Final contract checks | Bug fixes only | Bug fixes | Web prod build, CSP, Lighthouse |

**Milestones:** M1 (W2) unblock · Gate 1 (W4) backend core + AR check · Gate 2 (W6) freeze + B2B check · RC (W8).

## 5. Unblocking rules (Umaya/Dilma pace must not stall others)

1. **Contract-first:** W1 PR with Zod types + `API_DESIGN.md` stubs for `user`, `outfit`, `notification`, `vendor`; mobile/web build on MSW mocks immediately.
2. **Critical path = Dimath / Malan / Chamath.** Umaya/Dilma hold leaf work.
3. **Fallback owners:** `outfit` → Dimath, `vendor` → Dimath, `notification` → mobile polling `GET /jobs/:id`. Automatic takeover at Gate 1 if no open PR.
4. **Visible pace:** one SEV issue per task with a date; no PR activity for 3 working days → Dimath pings; `PROGRESS.md` ticked per PR.
5. **Reviewable PRs** (≤ 2000 lines), merged continuously; no big-bang branches.

## 6. Cut lines (apply at Gates, in order)

1. iOS ARKit → Android-only AR demo.
2. `size` → rule-based table only.
3. `analytics` → 3 aggregate widgets with k=20.
4. `admin` → Bull Board only.
5. Web B2B polish → vendor catalog + API keys only.

**Never cut:** auth, data isolation, consent, deletion, deploy + backups, tests for P0 modules.

## 7. iOS build path

Chamath has the Mac (Xcode signing); Dimath's iPhone is the test device. No paid Apple Developer account confirmed — free Apple ID signing installs dev builds on a registered device (expires every 7 days, ≤ 3 apps, no TestFlight/EAS iOS cloud builds/APNs). Chamath confirms account status by end of W1. iOS push only if a paid account exists; Android push is the default.

## 8. Operational notes

- Branch per task: `feature/SEV-<n>-<short-summary>` off `develop`. PRs ≤ 2000 changed lines (`REPOSITORY_MANAGEMENT.md`).
- Body metrics/photos are consumer-private — never exposed to vendor/B2B endpoints, never logged. Applies to `user`, `size`, `analytics`, `wardrobe`, `avatar`.
- Callback handlers stay idempotent (terminal job states immutable). Pair Dimath + Umaya before her `outfit` job consumer.
- Dilma's `vendor`/`analytics` are her first backend modules — pair with Dimath in W1–2 on controller→service→repository, Swagger, guards.
- Dimath is the highest-load lane (`user`, try-on, Android AR, ops, iOS AR fallback) — if tight, deploy/monitoring work shifts to Malan/Chamath.
- Update `PROGRESS.md` per PR — tick boxes only when done *and* verified, add a dated Changelog line.
