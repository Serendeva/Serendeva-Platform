# Séréndeva Platform — Team Workload Breakdown

> Scope: **`serendeva-platform`** repo only (NestJS API, Next.js web, Expo mobile, shared packages). `serendeva-ai` (worker + FIM) is a separate repo/team, led by Chamath — its own workload split is tracked there.
>
> Baseline: `PROGRESS.md` — Phase 0 (scaffold) is complete. This document plans Phase 1 (core consumer backend) and Phase 2 (B2B + mobile UX), team-assignment layer on top of the phases already defined there.

**Last updated:** 2026-07-18

---

## 1. Roster

| Person | Primary role | Owns |
|---|---|---|
| **You (lead)** | Repo lead, core backend, mobile app, Android AR | `auth`, `storage`, `wardrobe`, `avatar` modules (hardest backend pieces) + cross-repo contract (`packages/types`) + mobile app RN layer (shared w/ Chamath) + Android/Kotlin AR (ARCore) |
| **Chamath** | Leads `serendeva-ai` (separate repo/team) + mobile app + iOS AR | Mobile app RN layer (shared w/ you) + iOS/Swift AR (ARKit) — his `serendeva-ai` workload is out of scope here |
| **3rd boy** | Backend | `calendar`, `outfit` modules; Phase 2: `vendor`, `analytics`, `size` modules; shares web dashboard build |
| **Girl A** | Frontend + some backend | Web design/dev (shared) + `user` module (profile/body-metrics) + `notification` module (WS gateway/push) |
| **Girl B** | Frontend design lead (web + mobile) | Web design + dev (shared) + **mobile UX design** (Figma/mockups only — implementation stays with you/Chamath) |

Mobile (`apps/mobile`) code — both RN screens and native AR bridges — is exclusively yours + Chamath's. Web (`apps/web`) is shared across Girl A, Girl B, and the 3rd boy.

---

## 2. Dependency order (why the sequencing below)

`auth` (JWT + guards) and `storage` (R2 upload pipeline) block almost everything else — every other module either needs an authenticated user or needs to persist an uploaded asset. Both stay on the lead; other backend work starts against DTOs/mocks and wires to the real thing once these land.

---

## 3. 16-Week Schedule (Phase 1)

> **12 development weeks + 4 testing weeks.** Development runs in six 2-week bands (each band = one of the old sprints). Phase 1 fills the full 12 weeks; Phase 2 is deferred (see §4). Dependency order from §2 is baked in: `auth` (wk 1–2) then `storage` (wk 3–4) unblock everything downstream — other work starts against DTOs/mocks and wires to the real thing after.

### Development — weeks 1–12

| Weeks | You (lead) | 3rd boy | Girl A | Girl B | You + Chamath (mobile) |
|---|---|---|---|---|---|
| **1–2** · Auth | `auth` module — register/login/refresh/guards/RBAC (`API_DESIGN.md` §2, `SECURITY.md` §3). **Blocks everyone.** | `calendar` scaffolding/DTOs against auth stubs | Web auth screens (login/register) — design + dev | Web design system (`components/ui/*`, `layout/*`) + **mobile auth screen mockups** | Mobile auth screens (`(auth)/login.tsx`, `register.tsx`), wired once `auth` is live (end wk 2) |
| **3–4** · Storage | `storage` infra — magic-byte check, `sharp` re-encode, record-before-upload, signed URLs. Foundational for wardrobe/avatar/vendor | `calendar` module — events CRUD + Google Calendar OAuth | `user` module — profile + body-metrics CRUD (`PUT/GET /users/me/body-metrics`, `POST /body-metrics/detect` enqueue). Mind `CONSENT_REQUIRED` gate + never-log-body-data rule | Web dashboard shell (sidebar/header) + landing page + **mobile wardrobe mockups** (grid, add-flow, detail) | Mobile wardrobe screens (UI only, no live data) |
| **5–6** · Wardrobe | `wardrobe` module — garment CRUD + `garment:process` BullMQ enqueue + idempotent callback (`CONTRACTS_AND_EVENTS.md` §3.2, §4.3). **First cross-repo contract test — coordinate with Chamath on worker side** | `outfit` module — recommendation strategies (daily/event/weather) + schedule | Finish `user`; start `notification` (WS gateway + push) once free | Web catalog screens against mock data (Vendor API is Phase 2 — don't block) | Mobile wardrobe screens wired to real API |
| **7–8** · Avatar | `avatar` module — `avatar:generate` enqueue, status, `avatar/try-on` render | Finish `outfit`; start `admin` scaffold | Finish `notification` module | Web analytics/settings/api-keys placeholders + **mobile avatar/try-on mockups** (non-AR 3D viewer) | Mobile avatar/try-on screens (`react-three-fiber` viewer) once `avatar` API ready |
| **9–10** · Contract + admin | Publish JSON Schema for `serendeva-ai` (CI step, `REPOSITORY_MANAGEMENT.md` §6); harden `auth`/`storage` | `admin` module | Finalize `notification` push; wire WS to web + mobile | Web polish; connect real screens where APIs are ready; design QA | Mobile notification wiring + screen polish |
| **11–12** · Integration + freeze | Harden `wardrobe`/`avatar`; contract-version review; cross-module integration | Bugfixes; finish `admin` | End-to-end `user`/`notification` flows | Mobile UX consistency pass; web responsive + a11y | Integrate all modules end-to-end. **Feature-freeze end of wk 12** |

### Testing — weeks 13–16

| Week | Focus | Owners |
|---|---|---|
| **13** | Unit + integration coverage per module (Vitest); **cross-repo contract round-trip** — payload/callback validated against `serendeva-ai` | Each owner tests own module; You + Chamath drive contract tests |
| **14** | API E2E (`apps/api/test/*.e2e-spec`), web E2E (Playwright), mobile flow tests; **data-isolation tests** (body metrics never reach vendor endpoints or logs) | 3rd boy (calendar/outfit/admin), Girl A (user/notification isolation), Girl B (web Playwright), You + Chamath (mobile) |
| **15** | Security review (`SECURITY.md` — RBAC, refresh-token reuse detection, upload sanitization); latency budgets + queue load test (`OPERATIONS_AND_RELIABILITY.md`); idempotency stress on callbacks | You (security lead + auth/storage/wardrobe/avatar), Girl A (data-isolation audit) |
| **16** | UAT + bug bash + regression; fix critical bugs; release-candidate hardening; tick `PROGRESS.md` boxes with dated Changelog | Everyone |

---

## 4. Phase 2 — B2B & mobile UX (deferred beyond the 16-week window)

Stage 2 — **out of scope for the 16 weeks above.** Ownership map retained for reference:

| Who | Task |
|---|---|
| 3rd boy (you review) | `vendor`, `analytics` (k=20 anonymization), `size` modules |
| Girl A + Girl B + 3rd boy | Real web dashboard screens wired to Vendor/Analytics/Size APIs |
| Girl B | Mobile outfits/calendar/profile mockups + AR camera overlay UX (`try-on/ar.tsx` UI layer, not native rendering) |
| You | Android/Kotlin AR module (ARCore) via JSI (`native-modules/android/`) |
| Chamath | iOS/Swift AR module (ARKit) via JSI (`native-modules/ios/`) |
| You + Chamath | Mobile AR camera view + outfits/calendar screens wired live |

---

## 5. Operational notes

- Branch per task: `feature/SEV-<n>-<short-summary>` off `develop`. PRs ≤ 400 changed lines (`REPOSITORY_MANAGEMENT.md`).
- Body metrics/photos are consumer-private — never expose to vendor/B2B endpoints, never log them. Applies directly to Girl A's `user` module and your `wardrobe`/`avatar` work.
- Wardrobe/Avatar callback handlers must stay idempotent (terminal job states are immutable) — the trickiest correctness requirement in Phase 1. Worth a pairing session between you and 3rd boy before he starts `outfit`'s job consumer.
- Update `PROGRESS.md` as each module lands — tick boxes only when done *and* verified, add a dated Changelog line.
