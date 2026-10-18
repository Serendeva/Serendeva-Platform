# Séréndeva Platform — Workload Distribution (Per Member)

> Per-person view of the **8-week production sprint** (W1 = week of 2026-10-19, RC 2026-12-11). Week-grid, gates, cut lines and unblocking rules live in [`TEAM_WORKLOAD.md`](./TEAM_WORKLOAD.md). Rationale and gap list: `docs/superpowers/plans/2026-10-18-production-readiness-plan.md`. Scope: `serendeva-platform` repo only.

**Last updated:** 2026-10-18 (re-planned; supersedes the 2026-07-18 16-week plan)

---

## Roster at a glance

| Person | Role | Core ownership |
|---|---|---|
| **Dimath** | Repo lead, release lead, critical path, Android AR | `user` core, try-on, platform jobs, throttler, consent guard, deploy/Sentry/backups, security review, ARCore module |
| **Chamath** | `serendeva-ai` lead + iOS AR (has the Mac) | Worker incl. `catalog:process`, staging worker, round-trip tests, ARKit module |
| **Malan** | Mobile lead | All `apps/mobile` screens, notifications wiring, AR screen, E2E, store builds |
| **Umaya** | Leaf backend | Email adapter, `notification`, `outfit`, `size`, data-isolation audit |
| **Dilma** | Web + B2B backend slice | `vendor`, `analytics`, web dashboard, Playwright, reduced `admin` |

Critical-path owners: Dimath, Malan, Chamath. Umaya/Dilma hold leaf work with mocks + fallback owners (see `TEAM_WORKLOAD.md` §5).

---

## Dimath

- **W1** — Hygiene (delete stray `tatus --short`, commit `apps/mobile/scripts/`, branch protection, LICENSE). Contract PR with Malan. **`user` core** (`/users/me`, profile, body-metrics, consent) — unblocks everyone. Start `POST /avatar/try-on`. ARCore spike.
- **W2** — Redis throttler + Idempotency-Key; `ConsentGuard`; try-on endpoint; AR body-anchor prototype.
- **W3** — Platform jobs (`user:purge`, `assets:sweep-orphans`, `jobs:prune`, `tmp/body-photos` sweep); additive contract bump (`catalog`, `size`, `analytics`).
- **W4** — Deploy pipeline (real `deploy-api/web.yml`, `migrate deploy`, prod compose, nginx TLS + WS, hardened images, CI docker build); Sentry; backups. **Gate 1.**
- **W5** — Round-trip with Chamath; AR 60 FPS + LOD; freeze AR bridge API.
- **W6** — Security review (authz/IDOR, `SECURITY.md`); load + queue test. **Gate 2.**
- **W7–8** — Own-module tests (auth/storage/wardrobe/avatar/user); restore drill; RC tag; go/no-go. Fallback owner for `outfit`, `vendor`, iOS AR.

## Chamath

- **W1** — Worker reads `envelope.data`; implements v1.1.0 schemas; confirms Apple Developer account status.
- **W2–3** — Staging worker (Droplet B, CPU-only); `catalog:process` (bg removal + attributes).
- **W4** — Start ARKit Expo Module mirroring Dimath's TS bridge interface.
- **W5** — Cross-repo round-trip (`garment:process`, `avatar:generate`, `avatar:render-try-on`, `outfit:recommend`, `catalog:process`), incl. failure/idempotency cases.
- **W6–7** — ARKit on Dimath's iPhone (free-signed build); worker hardening: retries/DLQ/latency.
- **W8** — Final contract checks. If ARKit is not rendering at Gate 1, Dimath takes over.

## Malan

- **W1** — EAS dev-client verified on real Android + iPhone; contract PR with Dimath; Profile vs mocks → real `/users/me`.
- **W2** — Try-on screen real; notification wiring via polling `GET /jobs/:id`.
- **W3–4** — Outfits screen vs mock server, then real `outfit` endpoints (replace `OutfitRemoteDataSource` stub); push + socket when Umaya lands.
- **W5** — AR screen against Dimath's frozen bridge; size display.
- **W6** — **Mobile feature freeze.** Sentry, a11y, empty/error/offline states.
- **W7** — Maestro E2E (register → scan → avatar → wardrobe → try-on → AR → calendar); EAS production builds + internal tracks.
- **W8** — Bug fixes only.

## Umaya

- **W1** — Resend adapter + email templates behind `EMAIL_SERVICE`; review Dimath's `user` PR.
- **W2** — `DELETE /users/me` + body-metrics extras; start `notification`.
- **W3–4** — `notification`: Socket.io gateway (JWT handshake, `job:*`, `outfit:suggested`) + Expo push registry. Start `outfit`. **`outfit` PR open by end of W4** (else Dimath takes over).
- **W5** — Finish `outfit` (daily/event/weather, non-repetition, `outfit:recommend` on `JobResultService`).
- **W6** — `size` rule-based mapping (cut-able).
- **W7** — Module tests + **data-isolation audit** (body metrics never in vendor/analytics responses, logs, WS payloads).
- **W8** — Bug fixes.

## Dilma

- **W1** — Web hardening (verify-email/reset pages, responsive, a11y); NestJS layering pairing with Dimath.
- **W2–4** — `vendor`: registration/roles, catalog CRUD + upload (storage pipeline), hashed API keys, `catalog:process` enqueue + handler. **`vendor` PR open by end of W4** (else scope shrinks to catalog + API keys, Dimath assists).
- **W4–6** — `analytics` (event ingest, k=20 aggregates, no per-user data); wire dashboard / analytics / api-keys / settings pages to real endpoints. Reduced `admin`: Bull Board + deactivate user. **Web freeze end W6.**
- **W7** — Playwright E2E (auth, catalog, analytics, api-keys); mobile UX/a11y QA with Malan.
- **W8** — Web prod build, CSP/headers, Lighthouse.

---

## Shared sprint rules

| Gate | When | Check |
|---|---|---|
| **M1** | W2 end | `/users/me` live; try-on in review; AR renders a GLB on device; contract additions drafted; hygiene done |
| **Gate 1** | W4 end | Backend core merged; staging deploy works; AR on-device demo (else decide iOS owner); `outfit` + `vendor` PRs exist |
| **Gate 2** | W6 end | Mobile + web frozen; round-trip green on staging; B2B slice measurable (else apply cut lines) |
| **RC** | 2026-12-11 | P0 gaps closed; E2E + security + load pass; restore drill done; `PROGRESS.md` current |

## Notes

- Branch per task: `feature/SEV-<n>-<short-summary>` off `develop`. PRs ≤ 2000 changed lines. Tick `PROGRESS.md` per PR.
- Body metrics/photos are consumer-private — never exposed to vendor/B2B, never logged. Applies to `user`, `size`, `analytics`, `wardrobe`, `avatar`.
- Callback handlers stay idempotent (terminal states immutable). Pair Dimath + Umaya before `outfit` consumer.
- No PR activity for 3 working days on a task → Dimath pings; fallback owner takes over at Gate 1.
- Dimath is the highest-load lane; deploy/monitoring work may shift to Malan/Chamath if needed.
