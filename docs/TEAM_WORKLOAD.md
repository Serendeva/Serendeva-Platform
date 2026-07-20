# Séréndeva Platform — Team Workload Breakdown

> Scope: **`serendeva-platform`** repo only (NestJS API, Next.js web, Expo mobile, shared packages). `serendeva-ai` (worker + FIM) is a separate repo/team, led by Chamath — its own workload split is tracked there.
>
> Baseline: `PROGRESS.md` — Phase 0 (scaffold) is complete. This document plans Phase 1 (core consumer backend) and Phase 2 (B2B + native AR), team-assignment layer on top of the phases already defined there.

**Last updated:** 2026-07-18

---

## 1. Roster

| Person | Primary role | Owns |
|---|---|---|
| **Dimath (lead)** | Repo lead, core backend, cross-repo contract, Android AR, `serendeva-ai` contributor | `auth`, `storage`, `wardrobe`, `avatar` modules (hardest backend pieces) + cross-repo contract (`packages/types`) + native Android/Kotlin AR (ARCore) + contributes to `serendeva-ai` repo |
| **Chamath** | Leads `serendeva-ai` (separate repo/team) + iOS AR | `serendeva-ai` worker + FIM (separate repo — out of scope here) + native iOS/Swift AR (ARKit) |
| **Malan** | Backend + mobile RN | `calendar` module + **all mobile RN screens** (`apps/mobile` React Native layer) |
| **Umaya** | Backend + some frontend/design | `user`, `notification`, `outfit` modules + web auth screens + **shares mobile UI mockups** (wardrobe, notification screens) |
| **Dilma** | Frontend design lead + some backend | Web design system + dashboard + mobile UX mockups (Figma) + **`admin` module (backend)** |

**Mobile split:** RN screens (`apps/mobile`) are **Malan's**. Native AR bridges (Kotlin/Swift) are **Dimath + Chamath's** (Phase 2, prototyped wk 9–12). Web (`apps/web`) is shared across **Umaya + Dilma**. Mobile UX mockups (Figma) are **Dilma-led, shared with Umaya**. Backend is spread across Dimath, Malan, Umaya, and Dilma (`admin`).

---

## 2. Dependency order (why the sequencing below)

`auth` (JWT + guards) and `storage` (R2 upload pipeline) block almost everything else — every other module either needs an authenticated user or needs to persist an uploaded asset. Both stay on the lead (Dimath); other backend work starts against DTOs/mocks and wires to the real thing once these land. Mobile RN screens (Malan) wire to each API as it goes live.

---

## 3. 16-Week Schedule (Phase 1)

> **12 development weeks + 4 testing weeks.** Development runs in six 2-week bands. Phase 1 fills the full 12 weeks; native AR + B2B are Phase 2 (see §4), though the native AR bridge is prototyped in wk 9–12. Dependency order from §2 is baked in: `auth` (wk 1–2) then `storage` (wk 3–4) unblock everything downstream.
>
> **Load note:** Malan (calendar + all mobile RN) is the single heaviest lane — sequencing below keeps tasks staggered, not parallel. Umaya (3 backend modules + web auth + shared mockups) and Dilma (design + `admin` backend) are cross-loaded on purpose. Watch Malan for slippage; Dimath/Dilma pick up overflow.

### Development — weeks 1–12

| Weeks | Dimath (lead) | Chamath | Malan | Umaya | Dilma |
|---|---|---|---|---|---|
| **1–2** · Auth | `auth` module — register/login/refresh/guards/RBAC (`API_DESIGN.md` §2, `SECURITY.md` §3). **Blocks everyone.** | `serendeva-ai` worker foundation (separate repo) | `calendar` scaffolding/DTOs vs auth stubs + mobile auth screens (`(auth)/login.tsx`, `register.tsx`), wired once `auth` live (end wk 2) | Web auth screens (login/register) — design + dev | Web design system (`components/ui/*`, `layout/*`) + mobile auth mockups |
| **3–4** · Storage | `storage` infra — magic-byte check, `sharp` re-encode, record-before-upload, signed URLs | `serendeva-ai` worker + contract review w/ Dimath | `calendar` module — events CRUD + Google Calendar OAuth + mobile wardrobe screens (UI only) | `user` module — profile + body-metrics CRUD (`CONSENT_REQUIRED` gate, never-log rule) + mobile wardrobe mockups (w/ Dilma) | Web dashboard shell (sidebar/header) + landing page |
| **5–6** · Wardrobe | `wardrobe` — garment CRUD + `garment:process` enqueue + idempotent callback (`CONTRACTS_AND_EVENTS.md` §3.2/§4.3). **First cross-repo contract test w/ Chamath** | `serendeva-ai` worker (`garment:process`) — contract-test partner | Finish `calendar`; mobile wardrobe wired to real API | Finish `user`; start `notification` (WS gateway + push) | Web catalog screens vs mock data |
| **7–8** · Avatar | `avatar` — `avatar:generate` enqueue, status, `avatar/try-on` render | `serendeva-ai` worker (`avatar:generate`) | Mobile avatar/try-on screens (`react-three-fiber` viewer) once `avatar` API ready | Finish `notification` module + mobile notification mockups | Web analytics/settings/api-keys placeholders + mobile avatar/try-on mockups |
| **9–10** · Contract + AR spike | Publish JSON Schema for `serendeva-ai` (CI, `REPOSITORY_MANAGEMENT.md` §6); harden `auth`/`storage`; **spike Android/Kotlin AR (ARCore) bridge** | `serendeva-ai` lead; **spike iOS/Swift AR (ARKit) bridge** | Mobile notification wiring + screen polish | `outfit` module — recommendation strategies (daily/event/weather) + schedule | Web polish + design QA; **start `admin` module (backend)** — pair w/ Dimath on NestJS patterns |
| **11–12** · Integration + freeze | Harden `wardrobe`/`avatar`; contract-version review; AR bridge spike cont.; cross-module integration | `serendeva-ai` hardening; AR bridge spike cont. | Integrate all mobile screens end-to-end. **Mobile feature-freeze end of wk 12** | Finish `outfit`; bugfixes | Finish `admin` module; mobile UX consistency pass; web responsive + a11y |

### Testing — weeks 13–16

| Week | Focus | Owners |
|---|---|---|
| **13** | Unit + integration coverage per module (Vitest); **cross-repo contract round-trip** (payload/callback vs `serendeva-ai`) | Each owner tests own module; Dimath + Chamath drive contract tests |
| **14** | API E2E (`apps/api/test/*.e2e-spec`), web E2E (Playwright), mobile flow tests; **data-isolation tests** (body metrics never reach vendor endpoints or logs) | Malan (calendar/mobile), Umaya (user/notification/outfit isolation), Dilma (web Playwright + `admin`), Dimath (auth/storage/wardrobe/avatar) |
| **15** | Security review (`SECURITY.md` — RBAC, refresh-token reuse detection, upload sanitization); latency budgets + queue load test (`OPERATIONS_AND_RELIABILITY.md`); idempotency stress on callbacks | Dimath (security lead), Umaya (data-isolation audit) |
| **16** | UAT + bug bash + regression; fix critical bugs; RC hardening; tick `PROGRESS.md` boxes with dated Changelog | Everyone |

---

## 4. Phase 2 — B2B & native AR (deferred beyond the 16-week window)

Stage 2 — **out of scope for the 16 weeks above** (native AR bridge is only *prototyped* in wk 9–12; full build is here). Ownership map:

| Who | Task |
|---|---|
| Malan (Dimath reviews) | `vendor`, `analytics` (k=20 anonymization), `size` modules |
| Umaya + Dilma + Malan | Real web dashboard screens wired to Vendor/Analytics/Size APIs |
| Dilma | Mobile outfits/calendar/profile mockups + AR camera overlay UX (`try-on/ar.tsx` UI layer) |
| Dimath | Android/Kotlin AR module (ARCore) via JSI (`native-modules/android/`) — full build |
| Chamath | iOS/Swift AR module (ARKit) via JSI (`native-modules/ios/`) — full build |
| Malan | Mobile AR camera view + remaining RN screens wired live |

---

## 5. Operational notes

- Branch per task: `feature/SEV-<n>-<short-summary>` off `develop`. PRs ≤ 400 changed lines (`REPOSITORY_MANAGEMENT.md`).
- Body metrics/photos are consumer-private — never expose to vendor/B2B endpoints, never log them. Applies directly to Umaya's `user` module and Dimath's `wardrobe`/`avatar` work.
- Wardrobe/Avatar callback handlers must stay idempotent (terminal job states are immutable) — the trickiest correctness requirement in Phase 1. Worth a pairing session between Dimath and Umaya before her `outfit` job consumer.
- `admin` is Dilma's first backend module — pair her with Dimath at the wk 9 start (NestJS controller→service→repository layering, Swagger, guards) so she's not blocked.
- Malan is the single load-risk lane (see §3 note) — review capacity at each 2-week band boundary; Dimath/Dilma absorb overflow.
- Update `PROGRESS.md` as each module lands — tick boxes only when done *and* verified, add a dated Changelog line.
