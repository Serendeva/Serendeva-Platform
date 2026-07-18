# Séréndeva Platform — Workload Distribution (Per Member)

> Per-person view of the 16-week plan (12 dev + 4 test). Week-grid view lives in [`TEAM_WORKLOAD.md`](./TEAM_WORKLOAD.md). Scope: `serendeva-platform` repo only.

**Last updated:** 2026-07-18

---

## Roster at a glance

| Person | Role | Core ownership |
|---|---|---|
| **Dimath (lead)** | Repo lead, core backend, Android AR, `serendeva-ai` contributor | `auth`, `storage`, `wardrobe`, `avatar` + cross-repo contract + native Android/Kotlin AR |
| **Chamath** | Leads `serendeva-ai` (separate repo) + iOS AR | `serendeva-ai` worker/FIM (out of scope here) + native iOS/Swift AR |
| **Malan** | Backend + mobile RN | `calendar` module + all mobile RN screens |
| **Umaya** | Backend + some design | `user`, `notification`, `outfit` + web auth screens + shared mobile mockups |
| **Dilma** | Frontend design lead + some backend | web design system/dashboard + mobile UX mockups + `admin` module (backend) |

**Splits:** RN screens → Malan. Native Kotlin/Swift AR → Dimath + Chamath (Phase 2, prototyped wk 9–12). Web → Umaya + Dilma. Mobile mockups → Dilma-led, shared w/ Umaya. Backend spread across Dimath, Malan, Umaya, Dilma (`admin`).

---

## Dimath (lead)

Hardest backend pieces + the two blockers (`auth`, `storage`) + cross-repo contract + native Android AR. Also contributes to the `serendeva-ai` repo. **No RN screens.**

- **wk 1–2** — `auth` module: register/login/refresh, JWT + rotating hashed refresh tokens, guards/RBAC. **Blocks everyone.**
- **wk 3–4** — `storage` infra: magic-byte check, `sharp` re-encode, record-before-upload, signed URLs.
- **wk 5–6** — `wardrobe`: garment CRUD + `garment:process` enqueue + idempotent callback. First cross-repo contract test w/ Chamath.
- **wk 7–8** — `avatar`: `avatar:generate` enqueue, status, `avatar/try-on` render.
- **wk 9–10** — Publish JSON Schema for `serendeva-ai` (CI); harden `auth`/`storage`; **spike Android/Kotlin AR (ARCore) bridge**; pair Dilma into `admin`.
- **wk 11–12** — Harden `wardrobe`/`avatar`; contract-version review; AR spike cont.; cross-module integration.
- **wk 13–16 (test)** — Own auth/storage/wardrobe/avatar tests + contract round-trip; **security-review lead** (wk 15).

## Chamath

Leads `serendeva-ai` (separate repo — its workload tracked there) + native iOS AR. **No RN screens.**

- **wk 1–8** — `serendeva-ai` worker/FIM build (separate repo). Contract-test partner for Dimath's `wardrobe`/`avatar` enqueues (wk 5–8).
- **wk 9–10** — `serendeva-ai` lead; **spike iOS/Swift AR (ARKit) bridge**.
- **wk 11–12** — `serendeva-ai` hardening; AR bridge spike cont.
- **wk 13–16 (test)** — Drive cross-repo contract tests (worker side).

## Malan

`calendar` module + **all mobile RN screens** (`apps/mobile`). Single heaviest lane — calendar front-loaded, mobile spread across all bands.

- **wk 1–2** — `calendar` scaffolding/DTOs vs auth stubs + mobile auth screens (wired end wk 2).
- **wk 3–4** — `calendar` module (events CRUD + Google Calendar OAuth) + mobile wardrobe screens (UI only).
- **wk 5–6** — Finish `calendar`; mobile wardrobe wired to real API.
- **wk 7–8** — Mobile avatar/try-on screens (`react-three-fiber` viewer).
- **wk 9–10** — Mobile notification wiring + screen polish.
- **wk 11–12** — Integrate all mobile screens end-to-end. **Mobile feature-freeze end of wk 12.**
- **wk 13–16 (test)** — calendar + mobile flow/E2E tests; integration.

## Umaya

`user`, `notification`, `outfit` modules + web auth screens + **shares mobile UI mockups** with Dilma (wardrobe, notification screens).

- **wk 1–2** — Web auth screens (login/register): design + dev.
- **wk 3–4** — `user` module: profile + body-metrics CRUD (`CONSENT_REQUIRED` gate, never-log rule) + mobile wardrobe mockups (w/ Dilma).
- **wk 5–6** — Finish `user`; start `notification` (WS gateway + push).
- **wk 7–8** — Finish `notification` module + mobile notification mockups.
- **wk 9–10** — `outfit` module: recommendation strategies (daily/event/weather) + schedule.
- **wk 11–12** — Finish `outfit`; bugfixes.
- **wk 13–16 (test)** — user/notification/outfit tests + **data-isolation audit** (body metrics never in vendor endpoints or logs).

## Dilma

Web design system/dashboard + mobile UX mockups (Figma) + **`admin` module (backend)** — her first backend, paired with Dimath.

- **wk 1–2** — Web design system (`components/ui/*`, `layout/*`) + mobile auth mockups.
- **wk 3–4** — Web dashboard shell (sidebar/header) + landing page.
- **wk 5–6** — Web catalog screens against mock data.
- **wk 7–8** — Web analytics/settings/api-keys placeholders + mobile avatar/try-on mockups.
- **wk 9–10** — Web polish + design QA; **start `admin` module (backend)** — pair w/ Dimath on NestJS layering (controller→service→repository), Swagger, guards.
- **wk 11–12** — Finish `admin` module; mobile UX consistency pass; web responsive + a11y.
- **wk 13–16 (test)** — `admin` tests + Web E2E (Playwright) + mobile UX/accessibility QA.

---

## Testing weeks (13–16) — shared focus

| Week | Focus |
|---|---|
| **13** | Unit + integration per module (Vitest); cross-repo contract round-trip vs `serendeva-ai`. |
| **14** | API E2E + web E2E (Playwright) + mobile flow; data-isolation tests. |
| **15** | Security review (`SECURITY.md`); latency budgets + queue load test; idempotency stress. |
| **16** | UAT + bug bash + regression; RC hardening; tick `PROGRESS.md` + dated Changelog. |

## Notes

- Branch per task: `feature/SEV-<n>-<short-summary>` off `develop`. PRs ≤ 400 changed lines.
- Body metrics/photos consumer-private — never expose to vendor/B2B, never log. Applies to Umaya's `user` + Dimath's `wardrobe`/`avatar`.
- Wardrobe/Avatar callbacks idempotent (terminal states immutable). Pair Dimath + Umaya before her `outfit` job consumer.
- `admin` is Dilma's first backend module — pair her with Dimath at wk 9 start so she's not blocked on NestJS patterns.
- **Load risk:** Malan is the single heaviest lane — check capacity at each 2-week boundary; Dimath/Dilma absorb overflow.
- Native AR full build + B2B are Phase 2, deferred beyond the 16-week window — see `TEAM_WORKLOAD.md` §4.
