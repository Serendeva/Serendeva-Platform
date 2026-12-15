# Dimath Jayasinghe: task progress log

> Started 2026-12-15 for the W6 iteration (14 - 20 Dec 2026). The plan and the categories are in `docs/DIMATH_TASK_OVERVIEW.md`. Everything here was checked: a result is listed only if the command ran, and a gap is listed under "Not verified". Test machine: Intel i7-13700H, 20 threads, Postgres 17 and Redis 7 in Docker for the API suite.

## BL-066 Final security review against the SECURITY.md checklist ([#185](https://github.com/Serendeva/Serendeva-Platform/issues/185))

- **Initial status:** Todo. Paper pass merged 14 Nov; #260 and #261 open and conflicting with `develop`.
- **Implementation:** merged `develop` into #260 and #261 (conflicts only in the `PROGRESS.md` changelog), squash-merged both with the owner's approval; ran the runtime pass on the local rig; draft PR [#278](https://github.com/Serendeva/Serendeva-Platform/pull/278) holds the fixes and the results:
  - the worker callback guard refuses an `INTERNAL_SERVICE_SECRET` under 32 characters in production (review finding 2);
  - `pnpm qa:secrets` scanned **0 commits and still exited 0** inside a git worktree; it now mounts the main `.git` directory and fails a whole-history scan that reads nothing;
  - `pnpm qa:api-fuzz 30 vendor` fuzzes as a vendor admin;
  - `docs/SECURITY_REVIEW_2026-11.md`: results table, checklist rows brought up to date, open items reclassified, Swagger facts.
- **Files:** `apps/api/src/modules/jobs/guards/internal-callback.guard.ts` (+ spec), `scripts/qa/gitleaks.sh`, `scripts/qa/api-fuzz.sh`, `scripts/qa/rig-lib.sh`, `docs/QA_TOOLS.md`, `docs/SECURITY_REVIEW_2026-11.md`, `PROGRESS.md`.
- **Tests and results:** `pnpm qa:secrets` 739 commits, no leaks, exit 0; a planted fake token exits 1; the scan fails with the guard line disabled (0 commits). `pnpm qa:api-fuzz`, consumer and vendor, 64 of 68 operations, 4,129 cases each, no 5xx. `pnpm rig:smoke` PASS; `pnpm rig:test-storage` 7 of 7; `pnpm audit --prod` lists no critical advisory. New guard tests (4) seen failing first. Full API suite 158 files, 2322 to 2353 passed (varies with the branch); `pnpm lint` and `pnpm typecheck` pass.
- **Current status:** partially completed; PR #278 is a draft against `develop`, mergeable, review required.
- **Remaining work:** owner decisions (Swagger in production; headers and TLS wording, finding 3); merge #278; the server items.
- **Blockers:** BL-063 (a server) for nginx headers and TLS, firewall, SSH, real R2 tokens, Resend, Google, Expo, Sentry.

## BL-065 Load and queue test against the latency budgets ([#183](https://github.com/Serendeva/Serendeva-Platform/issues/183))

- **Initial status:** Todo; the k6 baseline (#262) open.
- **Implementation:** #262 merged into `develop` (by the other session, with the owner's authority). New `pnpm qa:queue-wait [bursts] [jobs]` (draft PR [#279](https://github.com/Serendeva/Serendeva-Platform/pull/279), stacked on #278): runs bursts of `rig:smoke`, reads `queuedAt`, `startedAt`, `completedAt` of the `outfit:recommend` jobs from the rig database and compares the p95 of queue wait and of worker time with the 30 s budget. A burst holds at most 3 jobs because the API throttles one client to 10 uploads a minute.
- **Files:** `scripts/qa/queue-wait.sh`, `package.json`, `docs/QA_TOOLS.md`, `PROGRESS.md`.
- **Tests and results:** 9 jobs: queue wait p50 0.00 s, p95 0.01 s; worker processing p95 0.01 s (budget 30 s each). A first try with bursts of 4 hit `429` on the upload throttle (hence the cap of 3). With the queue-wait budget set to 0 in a copy, the script exited 1. The worker measured is the `Serendeva-AI` checkout at `ccd1792` (branch `chore/SEV-0-docker-local-models`).
- **Current status:** partially completed.
- **Remaining work:** the seeded wardrobe for the k6 list numbers; the upload and enqueue scenarios; merge #278 then retarget #279.
- **Blockers:** BL-103 (AI #29) for the upload and enqueue scenarios; BL-103 waits for BL-099, BL-100, BL-101 (Chamath).

## N5 Push the three local-only mobile branches ([#269](https://github.com/Serendeva/Serendeva-Platform/issues/269))

- **Initial status:** In progress, not done (due 8 Dec).
- **Implementation:** checked the three branches for secrets (gitleaks over each range: no leaks) and generated files; pushed `feature/SEV-0-mobile-insights` and `feature/SEV-0-mobile-wardrobe-find` as new remote branches. `feature/SEV-0-mobile-wardrobe-edit` **already exists on the remote with Malan's older, unrelated commits** (`947bc5b`), so pushing it would have needed a force-push: it was pushed as `feature/SEV-0-mobile-wardrobe-edit-dimath` instead, and Malan's branch is untouched.
- **Files:** none (git refs only).
- **Verified:** `git ls-remote` shows `a5be448` (insights), `0ba4784` (wardrobe-find), `f13ed1e` (wardrobe-edit-dimath), and `947bc5b` unchanged on `feature/SEV-0-mobile-wardrobe-edit`.
- **Current status:** done; the issue is still open.
- **Remaining:** tell Malan the commits to start from and the renamed branch (a comment on #269, not posted yet: waiting for the owner's go), then close the issue.

## N6 Try-on: an honest off switch ([#270](https://github.com/Serendeva/Serendeva-Platform/issues/270))

- **Initial status:** In progress, not started (merged by Fri 18 Dec).
- **Implementation:** draft PR [#280](https://github.com/Serendeva/Serendeva-Platform/pull/280). New setting `TRY_ON_ENABLED` (default off); with it off `POST /avatar/try-on` answers `503 TRY_ON_UNAVAILABLE` as its first step, before any lookup, cached render, job row, transaction or queue entry; mobile shows "Try-on pictures are not available yet." with no spinner and no retry.
- **Files:** `apps/api/src/config/try-on.config.ts`, `config.module.ts`, `modules/avatar/exceptions/try-on.exceptions.ts`, `modules/avatar/try-on/try-on.service.ts` (+ specs), `test/avatar-try-on-off.e2e-spec.ts`, `apps/api/vitest.config.ts`, `apps/api/.env.example`, `docker/rig/docker-compose.rig.yml`, `docs/API_REFERENCE.md`, `AGENTS/API_DESIGN.md`, `README.md`, `PROGRESS.md`; mobile `useTryOn.ts`, `OutfitTryOn.tsx`, `errors.ts`, `try-on.test.tsx`.
- **Tests and results:** new tests seen failing with the guard removed (3 unit, 1 e2e); full API suite 158 files, 2323 passed, 12 skipped; mobile 79 suites, 913 tests; `pnpm lint`, `pnpm typecheck`; after merging the moved `develop`, the avatar and try-on suites again (214 passed).
- **Current status:** implemented, draft PR, review required.
- **Remaining:** on a device or emulator (not run); the BL-072 Maestro step (no journey exists yet).

## N4 Require heightCm for the photo avatar flow ([#268](https://github.com/Serendeva/Serendeva-Platform/issues/268))

- **Initial status:** In progress, not started (contract change due Fri 18 Dec).
- **Implementation:** none. The card's hand-off (Chamath's field list by 11 Dec) was never posted; `avatarGenerateDataSchema` has no height field today (`measurements` is a free record), `bodyMeasureDataSchema` calls it `declaredHeightCm`. A new required field is a cross-repo contract change (version 1.3.0, AI schema regenerated), so the field name and unit need a decision rather than a guess.
- **Current status:** blocked.
- **Question for the owner:** use `declaredHeightCm` (positive number, centimetres, required for the photo flow), as in `body:measure`? If yes the platform side is a small, versioned change; Chamath regenerates the worker's schema.

## Approved audit follow-ups (not board cards)

| Id | PR | What changed | Result |
|---|---|---|---|
| D-5 | [#281](https://github.com/Serendeva/Serendeva-Platform/pull/281) | `apps/mobile/jest.config.js` caps Jest at `min(4, cores - 1)` workers | `pnpm test` under Turbo failed the mobile workspace before (11 suites, 19 tests, 5 s timeouts); after: exit 0, 79 suites, 912 tests |
| D-1 | [#282](https://github.com/Serendeva/Serendeva-Platform/pull/282) | New passwords 10 to 128 characters; `400 PASSWORD_TOO_COMMON` for a common one (bundled list, repeated character, straight run, product name), checked first in register, change, reset; sign-in unchanged; ADR `docs/decisions/password-policy.md` | tests seen failing first (3 flow tests, 32 policy cases); API 158 files, 2353 passed; mobile 912; types 312; web 114 |
| D-3 | [#283](https://github.com/Serendeva/Serendeva-Platform/pull/283) | Finished jobs kept 24 h in BullMQ (was 1 h); new `jobs-reconcile` schedule every 10 minutes (same job type with `{ only: 'stale-jobs' }`); contract schema unchanged (`4dc408f2…`); ADR `docs/decisions/job-result-recovery.md` | 2 of 4 new retention and schedule tests and 1 handler test failed without the change; new e2e shows a missed-event job ends `COMPLETED`; API 158 files, 2328 passed |
| D-2 | [#250](https://github.com/Serendeva/Serendeva-Platform/pull/250) | Already built by Dilma (BL-047) and merged into `develop`; no duplicate work | — |
| D-4 | — | Decision only: web is marketing, branding and the vendor portal; consumer pages come out after #250 (Dilma's area) | not started in code |

## Pull requests from this session

| PR | Base | State |
|---|---|---|
| [#278](https://github.com/Serendeva/Serendeva-Platform/pull/278) BL-066 | `develop` | draft, mergeable, review required |
| [#279](https://github.com/Serendeva/Serendeva-Platform/pull/279) BL-065 | #278's branch | draft |
| [#280](https://github.com/Serendeva/Serendeva-Platform/pull/280) N6 | `develop` | draft |
| [#281](https://github.com/Serendeva/Serendeva-Platform/pull/281) D-5 | `develop` | draft |
| [#282](https://github.com/Serendeva/Serendeva-Platform/pull/282) D-1 | `develop` | draft |
| [#283](https://github.com/Serendeva/Serendeva-Platform/pull/283) D-3 | `develop` | draft |

No reviewers were assigned (the owner's instruction). Branch protection needs one approval from the code owner on every PR into `develop` and `main`. **CI has not run on any of these:** they are drafts and the current workflow skips drafts, so the checks above are local.

## Not verified (this session)

CI on every PR above; the apps on a device or emulator with the N6 and D-1 changes; a real API restart for D-3; the server-only items of BL-066.
