# Production-Readiness Plan v2 (DRAFT — awaiting team approval)

**Date:** 2026-10-18 · **Deadline:** mid-December (RC **2026-12-11**, buffer to ~12-15) · **8 weeks**, W1 = week of 2026-10-19.
**Scope (confirmed by Dimath):** Stage 1 consumer MVP **+ B2B portal (best effort, vertical slice)** **+ native AR in final demo**.
**Basis:** PROGRESS.md (2026-10-17), AGENTS/WORKLOAD_DISTRIBUTION.md, code audit 2026-10-18.

Done: auth, storage, wardrobe, avatar (minus try-on), calendar, contract JSON-Schema pipeline, mobile auth/wardrobe/avatar screens, web landing/auth/catalog shell.
Empty `@Module({})` stubs: user, outfit, notification, admin, vendor, analytics, size. No WS gateway, push, real email, deletion/retention jobs, deploy, monitoring, E2E.

> **Reality check:** this scope is larger than 8 weeks comfortably holds for 5 people. Plan therefore has **hard cut lines (§5)**. Native AR + try-on + B2B slice are the three schedule risks; decide cuts at W4 and W6 gates, not at the end.

## 1. Gap list

| # | Gap | Tier |
|---|---|---|
| G1 | `user`: `/users/me`, profile, body-metrics CRUD, `CONSENT_REQUIRED`, never-log | P0 |
| G2 | `POST /avatar/try-on` + cache + `OUTFIT_NOT_READY` | P0 |
| G3 | `outfit` + `outfit:recommend` flow; mobile Outfits real data | P0 |
| G4 | `notification`: Socket.io gateway (`job:*`, `outfit:suggested`) + Expo push | P0 |
| G5 | Resend email adapter behind `EMAIL_SERVICE` | P0 |
| G6 | Account deletion/retention: `DELETE /users/me`, `user:purge`, `assets:sweep-orphans`, `jobs:prune`, `tmp/body-photos` sweep | P0 |
| G7 | Server-side `ConsentGuard` for body scan | P0 |
| G8 | Redis-backed throttler, per-route limits, Idempotency-Key | P0 |
| G9 | Deploy: real deploy workflows, `migrate deploy`, prod compose, nginx TLS+WS, hardened images, CI docker build | P0 |
| G10 | Sentry (api/web/mobile), backups + restore drill | P0 |
| G11 | Contract round-trip vs real `serendeva-ai` worker on staging | P0 |
| G12 | Mobile: EAS dev-client verified on device, notifications, prod builds | P0 |
| G14 | Tests: Playwright, Maestro, authz/IDOR, load, calendar/jobs e2e, new-module tests | P0 |
| G15 | Hygiene: delete `tatus --short`, commit `apps/mobile/scripts/`, LICENSE, branch protection | P0 |
| **G16** | **B2B slice:** `vendor` (register, catalog upload → `catalog:process`, API keys), `size` (cross-vendor mapping + recommend), `analytics` (k=20 anonymized aggregates), web dashboard on real data | **P1 (best effort)** |
| **G17** | **Native AR:** Android ARCore Expo module (Kotlin) + iOS ARKit (Swift) + RN bridge + 60 FPS LOD assets | **P0 for demo** |
| G13 | `admin`: reduced to Bull Board (queue view) + user deactivate endpoint | P2 |
| G18 | Payments/subscription | Out |

## 2. Per-member plan

### Dimath — try-on, ops, Android AR, release lead
- **W1:** G15 hygiene. Contract PR with Malan (see rules). **G1 `user` core** (`/users/me`, profile, body-metrics, consent; ~3 days, unblocks everyone). Then **G2 try-on**. Start **AR spike**: ARCore Expo Module scaffold, render a GLB anchored on plane.
- **W2:** G8 (Redis throttler, Idempotency-Key), G7 `ConsentGuard`. AR: load avatar+garment GLB, body-anchored overlay prototype.
- **W3:** G6 platform jobs (BullMQ repeatables). Define `catalog:process` payload + `size`/`analytics` contract additions (additive, `contractVersion` bump) — **by end W1 draft so Chamath can build**.
- **W4:** G9 deploy pipeline + nginx TLS + prod compose; G10 Sentry/backups. **Gate 1.**
- **W5:** G11 round-trip with Chamath. AR: 60 FPS pass, LOD, JS bridge API frozen for Malan.
- **W6:** security review (authz/IDOR, SECURITY.md); load/queue test. **Gate 2.**
- **W7–8:** own auth/storage/wardrobe/avatar tests, release gate, restore drill, RC tag.

### Chamath — `serendeva-ai` lead + iOS AR
- **W1–2:** worker reads `envelope.data`; implements `garment:process`, `avatar:generate`, `avatar:render-try-on`, `outfit:recommend` at `CONTRACT_VERSION 1.1.0`.
- **W2–4:** staging worker on Droplet B (CPU-only); add `catalog:process` (background removal + attributes for vendor catalogs).
- **W5:** G11 joint round-trip with Dimath.
- **W4–7:** **iOS ARKit** Expo Module mirroring Dimath's bridge API (same TS interface). Drops first if cut needed (§5).
- **W7–8:** worker hardening, retries/DLQ, latency numbers.

### Malan — mobile lead
- **W1:** EAS dev-client verified on real Android+iOS; Profile wired to `/users/me` as Umaya ships.
- **W2–3:** Try-on screen real; notification wiring (socket + Expo push tokens).
- **W3–5:** Outfits screen real (replace stub `OutfitRemoteDataSource`).
- **W5–6:** **AR screen** in RN against Dimath's frozen bridge; size-recommendation display (G16).
- **W6:** **Mobile feature freeze.** Sentry, a11y, empty/error/offline states.
- **W7:** Maestro E2E (register→scan→avatar→wardrobe→try-on→AR→calendar); EAS production builds + internal tracks.
- **W8:** bugs only.

### Umaya — leaf backend (must NOT sit on the critical path)
Critical `user` module moved to Dimath (W1). Umaya owns work others can mock around:
- **W1:** G5 Resend adapter + templates (tiny, drop-in behind `EMAIL_SERVICE`). Review Dimath's `user` PR; add `DELETE /users/me` + body-metrics extras on top (W2).
- **W2–4:** **G4 `notification`** (WS gateway JWT handshake + push token registry). Mobile uses **polling on `GET /jobs/:id`** until it lands, so it blocks nobody.
- **W3–5:** **G3 `outfit`** (daily/event/weather, non-repetition, `outfit:recommend` via `JobResultService`). **Hard deadline: PR open by W4 end.** Malan builds the Outfits screen against contract types + mock server from W3. If no PR by Gate 1, Dimath takes over.
- **W6–7:** `size` rule-based mapping (cut-able, §5), then module tests + **data-isolation audit**.

### Dilma — web + B2B slice (leaf work; nothing else depends on it)
- **W1–2:** web hardening (verify-email/reset pages, responsive, a11y); NestJS layering pairing with Dimath.
- **W2–4:** **`vendor`**: registration/roles, catalog CRUD + upload (reuse storage pipeline), hashed API keys, `catalog:process` enqueue + handler.
- **W4–6:** **`analytics`** (ingest, k=20 aggregates) + wire dashboard/analytics/api-keys/settings pages to real endpoints.
- **W6:** web freeze. **W7:** Playwright E2E. **W8:** web prod build, CSP, Lighthouse.
- If no `vendor` PR open by Gate 1, Dimath/Umaya reassign scope down to catalog + API keys only (§5).

### Unblocking rules (so Umaya/Dilma pace can't stall others)
1. **Contract-first:** W1 Dimath + Malan land one PR with Zod types + API_DESIGN stubs for `user`, `outfit`, `notification`, `vendor`. Mobile/web build against these + a mock server (MSW) immediately.
2. **Critical path owners are Dimath / Malan / Chamath only:** auth, user, try-on, AR, worker, deploy. Umaya/Dilma own leaves.
3. **Fallback owners:** `outfit` -> Dimath, `vendor` -> Dimath, `notification` -> polling fallback. Takeover is automatic at Gate 1 if no open PR.
4. **Visible pace:** each task = SEV issue with date; no PR activity for 3 working days -> Dimath pings; PROGRESS.md ticked per PR.
5. **Reviewable PRs** (<=1000 lines), merged continuously; no big-bang branches.

## 3. Milestones & gates
| Date | Milestone | Exit |
|---|---|---|
| W2 end (11-01) | **M1 Unblock** | `/users/me` live; try-on merged or in review; AR spike renders a GLB on device; contract additions drafted; hygiene done |
| W4 end (11-15) | **M2 Backend core + Gate 1** | user, try-on, notification, email, platform jobs, vendor catalog upload merged; staging deploy works; **Gate 1: AR on-device demo of garment on body? if no → cut iOS AR** |
| W6 end (11-29) | **M3 Freeze + Gate 2** | outfit, analytics, size merged; mobile+web frozen; round-trip green. **Gate 2: B2B slice measurable? if not → ship vendor+catalog+api-keys only, drop size/analytics UI depth** |
| W8 end (12-13) | **RC** | P0 gaps closed; E2E/security/load pass; restore drill done; PROGRESS.md current |

## 4. Working rules
Branch `feature/SEV-<n>-…` off `develop`; PR ≤ 1000 lines; spec → plan → PR per module; **tick `PROGRESS.md` per PR**; additive contract changes only; 15-min twice-weekly sync (user module, worker staging, AR bridge, contract). Dimath reviews all contract PRs.

## 5. Cut lines (in order, apply at gates)
1. iOS ARKit → Android-only AR demo (ARCore).
2. `size` ML/depth → rule-based table mapping only.
3. `analytics` depth → 3 aggregate widgets with k=20.
4. `admin` → none (Bull Board only).
5. Web B2B polish → vendor catalog + API keys only.
Never cut: auth/data-isolation/consent/deletion, deploy+backup, tests for P0 modules.

## 6. Risks
1. `user` blocks mobile/size/deletion — W1 start, no slip.
2. AR 60 FPS + RN bridge is the highest-uncertainty item; Dimath splits time with ops. Mitigation: spike W1, Gate 1.
3. Chamath carries worker + `catalog:process` + iOS AR: overloaded; iOS AR is first cut.
4. Dilma's first backend modules; heavy pairing needed in W2.
5. Malan historically heaviest lane; AR + try-on + outfits + notifications in 5 weeks.
6. Cost: CPU-only worker; no GPU in MVP.

## 7. Decisions recorded (2026-10-18, Dimath)
- iOS: Dimath has an iPhone; a teammate has a Mac (needed for Xcode/ARKit; EAS cloud builds also work without Mac but need Apple Developer account).
- Chamath commits to iOS AR; **Dimath is fallback**, takes over at Gate 1 (W4) if ARKit isn't rendering. Dimath load is high (user, try-on, Android AR, ops, maybe iOS AR) -> ops tasks (G9/G10) may shift to Malan/Chamath if needed.
- Umaya/Dilma pace risk handled via §2 unblocking rules.

## 8. iOS build path (decided 2026-10-18)
- **Mac:** Chamath has one -> he builds/signs iOS with Xcode. Dimath's iPhone is the test device.
- **Apple Developer account:** none confirmed (Chamath may have one - to verify).
  - **No paid account:** free Apple ID signing works for installing dev builds on a registered iPhone via Xcode (build expires every 7 days, max 3 sideloaded apps, no TestFlight, no EAS cloud iOS builds). Enough for AR dev + a live demo on the phone.
  - **Paid account ($99/yr):** needed only for TestFlight / App Store / push notification certs (APNs). If push on iOS is demo-critical, someone must have one by W5.
- **Plan:** assume free signing as default; Chamath confirms account status by end of W1. Android is the safe path for push + store-style distribution (EAS APK/AAB).

## 9. Open items
1. Chamath: does he have a paid Apple Developer account? (confirm W1)
2. Is iOS push a demo requirement, or is Android push enough?
