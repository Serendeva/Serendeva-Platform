# Séréndeva Platform — Workload Distribution (Per Member)

> Per-person view of the 16-week plan (12 dev + 4 test). Week-grid view lives in [`TEAM_WORKLOAD.md`](./TEAM_WORKLOAD.md). Scope: `serendeva-platform` repo only.

**Last updated:** 2026-07-18

---

## Roster at a glance

| Person | Role | Core ownership |
|---|---|---|
| **You (lead)** | Repo lead, core backend, mobile, Android AR | `auth`, `storage`, `wardrobe`, `avatar` + cross-repo contract + mobile RN |
| **Chamath** | Mobile + iOS AR (leads `serendeva-ai`, out of scope here) | Mobile RN (shared w/ You) |
| **3rd boy** | Backend | `calendar`, `outfit`, `admin` |
| **Girl A** | Frontend + some backend | `user`, `notification` + web auth screens |
| **Girl B** | Frontend design lead | Web design system/dashboard + all mobile UX mockups |

---

## You (lead)

Hardest backend pieces + the two blockers (`auth`, `storage`) + cross-repo contract + mobile RN (with Chamath).

- **wk 1–2** — `auth` module: register/login/refresh, JWT + rotating hashed refresh tokens, guards/RBAC. **Blocks everyone.**
- **wk 3–4** — `storage` infra: magic-byte check, `sharp` re-encode, record-before-upload, signed URLs.
- **wk 5–6** — `wardrobe`: garment CRUD + `garment:process` enqueue + idempotent callback. First cross-repo contract test w/ Chamath.
- **wk 7–8** — `avatar`: `avatar:generate` enqueue, status, `avatar/try-on` render.
- **wk 9–10** — Publish JSON Schema for `serendeva-ai` (CI step); harden `auth`/`storage`.
- **wk 11–12** — Harden `wardrobe`/`avatar`; contract-version review; cross-module integration.
- **wk 13–16 (test)** — Own auth/storage/wardrobe/avatar tests + contract round-trip; **security-review lead** (wk 15).

## Chamath

Mobile RN with You. `serendeva-ai` workload tracked in that repo, not here.

- **wk 1–2** — Mobile auth screens (`(auth)/login.tsx`, `register.tsx`) w/ You, wired once `auth` live.
- **wk 3–4** — Mobile wardrobe screens (UI only) w/ You.
- **wk 5–6** — Mobile wardrobe wired to real API w/ You.
- **wk 7–8** — Mobile avatar/try-on (`react-three-fiber` viewer) w/ You.
- **wk 9–10** — Mobile notification wiring + screen polish w/ You.
- **wk 11–12** — Mobile end-to-end integration w/ You.
- **wk 13–16 (test)** — Drive cross-repo contract tests (worker side) + mobile flow/E2E.

## 3rd boy

Backend: `calendar`, `outfit`, `admin`.

- **wk 1–2** — `calendar` scaffolding/DTOs against auth stubs.
- **wk 3–4** — `calendar` module: events CRUD + Google Calendar OAuth.
- **wk 5–6** — `outfit` module: recommendation strategies (daily/event/weather) + schedule.
- **wk 7–8** — Finish `outfit`; start `admin` scaffold.
- **wk 9–10** — `admin` module.
- **wk 11–12** — Bugfixes; finish `admin`.
- **wk 13–16 (test)** — calendar/outfit/admin unit + E2E; integration.

## Girl A

`user` + `notification` modules + web auth screens.

- **wk 1–2** — Web auth screens (login/register): design + dev.
- **wk 3–4** — `user` module: profile + body-metrics CRUD. Mind `CONSENT_REQUIRED` gate + never-log-body-data rule.
- **wk 5–6** — Finish `user`; start `notification` (WS gateway + push).
- **wk 7–8** — Finish `notification` module.
- **wk 9–10** — Finalize `notification` push; wire WS to web + mobile.
- **wk 11–12** — End-to-end `user`/`notification` flows.
- **wk 13–16 (test)** — user/notification tests + **data-isolation audit** (body metrics never in vendor endpoints or logs).

## Girl B

Web design system/dashboard + all mobile UX mockups (Figma only — mobile implementation stays with You/Chamath).

- **wk 1–2** — Web design system (`components/ui/*`, `layout/*`) + mobile auth mockups.
- **wk 3–4** — Web dashboard shell (sidebar/header) + landing + mobile wardrobe mockups.
- **wk 5–6** — Web catalog screens against mock data.
- **wk 7–8** — Web analytics/settings/api-keys placeholders + mobile avatar/try-on mockups.
- **wk 9–10** — Web polish; connect real screens where APIs ready; design QA.
- **wk 11–12** — Mobile UX consistency pass; web responsive + a11y.
- **wk 13–16 (test)** — Web E2E (Playwright) + mobile UX/accessibility QA.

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
- Body metrics/photos consumer-private — never expose to vendor/B2B, never log. Applies to Girl A's `user` + your `wardrobe`/`avatar`.
- Wardrobe/Avatar callbacks idempotent (terminal states immutable). Pair You + 3rd boy before his `outfit` job consumer.
- Phase 2 (B2B, native AR) deferred beyond the 16-week window — see `TEAM_WORKLOAD.md` §4.
