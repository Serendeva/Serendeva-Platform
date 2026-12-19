# Dimath Jayasinghe: task overview for the current iteration

> Written 2026-12-15 from the live board (Serendeva org project 2, "Serendeva Project Management"), the issues and their comments, and the pull requests. It is a snapshot: the board is the source of truth. Progress and results are in `docs/DIMATH_TASK_PROGRESS.md`.

## Who and when

| Field | Details |
|---|---|
| Person | Dimath Jayasinghe, GitHub account `DimathJayasinghe` (checked with `gh api user`) |
| Current iteration | **W6 | 14 - 20 Dec 2026** (iteration id `fedd799b`, from the project's Iteration field; today is 15 Dec) |
| Items assigned to Dimath on the board | 37 in all: 16 Done, 21 open (counting epics and the `N` cards) |
| Assigned in the current iteration | **2**: BL-065 and BL-066 |
| Open items from earlier iterations that still matter now | BL-103 (blocks BL-065), BL-078, BL-079, BL-109, plus the `N` cards N1 to N6 that have no iteration |

The board's own `Priority` and `Size` fields are empty for every item. The priorities below come from the card text ("Priority:" line in the issue body).

## Current iteration (W6)

| Task | Issue | Status (board) | Priority | Progress (verified) | Remaining work | Dependencies | Relevant files | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| BL-066 Final security review against the SECURITY.md checklist | [#185](https://github.com/Serendeva/Serendeva-Platform/issues/185) | Todo | Must | **Partially completed.** #260 and #261 merged (14 Dec). Runtime pass done on the local rig; fixes and results in draft PR [#278](https://github.com/Serendeva/Serendeva-Platform/pull/278): callback secret length, secret scan that read 0 commits in a worktree, vendor-account fuzz, results table. Audit decisions D-1 and D-3 (PRs #282, #283) came from the same review | Owner decisions: Swagger in production (nginx already returns 404) and the headers/TLS wording (finding 3). Merge #278. Items that need a server stay open | BL-063 for the server items (nginx headers and TLS, firewall, SSH, real R2 tokens, Resend, Google, Expo, Sentry). Blocks BL-067 and the "make the repos public" step N1 | `docs/SECURITY_REVIEW_2026-11.md`, `scripts/qa/`, `.gitleaksignore`, `apps/api/src` (fixes) | Every checklist line is Code, Test, Checked on the rig, or "needs a server"; `pnpm qa:secrets` exits 0; `pnpm qa:api-fuzz` reports no 5xx (both seen on `develop`) |
| BL-065 Load and queue test against the latency budgets | [#183](https://github.com/Serendeva/Serendeva-Platform/issues/183) | Todo | Should | **Partially completed.** k6 baseline merged ([#262](https://github.com/Serendeva/Serendeva-Platform/pull/262)). Queue wait measured and documented in draft PR [#279](https://github.com/Serendeva/Serendeva-Platform/pull/279) (`pnpm qa:queue-wait`, 9 jobs, p95 0.01 s against a 30 s budget) | A seeded wardrobe for the k6 list numbers; the upload and enqueue scenarios; merge #278 then #279 | Upload and enqueue need BL-103 (AI [#29](https://github.com/Serendeva/Serendeva-AI/issues/29)), which needs BL-099, BL-100, BL-101 (Chamath, unmerged). Blocks BL-068 | `scripts/qa/`, `package.json`, `docs/QA_TOOLS.md` | `pnpm qa:load` exits 0 on a healthy rig and 1 when a budget is 1 ms (seen both); upload and enqueue p95 recorded after BL-103; `docs/QA_TOOLS.md` lists what is measured and what is not |

## Open items from earlier iterations (carried over)

| Task | Issue | Status (board) | Iteration | Progress | Remaining | Blocker |
|---|---|---|---|---|---|---|
| BL-103 Rig run: upload through the API, see READY with a thumbnail | AI [#29](https://github.com/Serendeva/Serendeva-AI/issues/29) | In progress | W4 | Not started on the worker side: `garment:process` handler exists but is not registered | Register the handler, run on the rig, record time and RAM | BL-099, BL-100, BL-101 (all chama-perera, In progress, unmerged). Target Fri 18 Dec |
| BL-109 MediaPipe landmark adapter: version spike | AI [#36](https://github.com/Serendeva/Serendeva-AI/issues/36) | In progress | W4 | Not started (the 1-point spike is Dimath's, the adapter is Chamath's) | Choose the mediapipe version with a proof in the final base image | Needs a Docker/Python 3.12 base-image run; not examined this session |
| BL-078 Android ARCore Expo Module | Platform [#194](https://github.com/Serendeva/Serendeva-Platform/issues/194) | In progress | W5 | Draft PR [#258](https://github.com/Serendeva/Serendeva-Platform/pull/258), emulator-limited | Owner decisions on scope; phone testing | Owner |
| BL-079 Freeze the AR bridge API | Platform [#195](https://github.com/Serendeva/Serendeva-Platform/issues/195) | In progress | W4 | Merged contract (#249) | Malan's review | Malan |
| BL-113 Rig run: create an avatar through the API | AI [#44](https://github.com/Serendeva/Serendeva-AI/issues/44) | In progress | W7 | Not started | Needs the avatar worker (BL-112) | Not due yet |
| N1 to N6 (no iteration) | [#265](https://github.com/Serendeva/Serendeva-Platform/issues/265) to [#270](https://github.com/Serendeva/Serendeva-Platform/issues/270) | In progress | none | **N5 done** (branches pushed); **N6 implemented** (PR [#280](https://github.com/Serendeva/Serendeva-Platform/pull/280)); N4 blocked; N1, N2, N3 not examined | N4 (contract change due Fri 18 Dec) needs the worker field list | N4: Chamath's field list was never posted on #268 |

## Categories

- **In Progress (board status):** N1 to N6, BL-078, BL-079, BL-103, BL-109, BL-113, BL-127, epics P10, P12.
- **Not Started:** BL-068 (W7), BL-050 (W8), N8, BL-062, BL-063 (no iteration; BL-062 and BL-068 need a server).
- **Partially Completed:** BL-065, BL-066 (current iteration).
- **Blocked:** BL-103 (needs BL-099/100/101), the upload and enqueue half of BL-065 (needs BL-103), the server half of BL-066 (needs BL-063), N4 (needs a field list and a decision on the contract field).
- **Completed, awaiting verification or merge:** N5 (verified on the remote; issue still open), N6 (draft PR #280), and the approved audit follow-ups D-1 (#282), D-3 (#283), D-5 (#281). None of these PRs has had CI run yet: all are drafts and the current workflow skips drafts.

## Execution order, and why

1. **N5** (5 minutes, overdue since 8 Dec): it unblocks Malan's BL-075, BL-076 and BL-131.
2. **BL-066 then BL-065** (current iteration; BL-065's baseline sits on BL-066's tooling). Both are as far as the rig allows; the rest waits for decisions, a server, or BL-103.
3. **N6** (merged-by Fri 18 Dec, small, blocks BL-072 and BL-081).
4. **Approved audit follow-ups** D-5, D-1, D-3 (each a small, independent change).
5. **N4**: asks for the worker field list and the field name first (contract change).
6. BL-103 and BL-109 are not Dimath's to finish alone (BL-103 waits for Chamath's three cards; BL-109's spike needs a base-image run) and are listed for planning.

## Approved audit follow-ups (no board card)

| Id | What | PR |
|---|---|---|
| D-1 | New passwords 10 to 128 characters and not a common one (`400 PASSWORD_TOO_COMMON`) | [#282](https://github.com/Serendeva/Serendeva-Platform/pull/282) |
| D-2 | Web token out of `localStorage`, refresh cookie, Sign out | Already built by Dilma's BL-047, merged as [#250](https://github.com/Serendeva/Serendeva-Platform/pull/250) |
| D-3 | A finished job whose event the API missed must not end as `TIMED_OUT` | [#283](https://github.com/Serendeva/Serendeva-Platform/pull/283) |
| D-4 | Web is marketing, branding and the vendor portal only | Decision recorded; the web code follows after #250 (Dilma's area) |
| D-5 | Cap Jest workers so `pnpm test` passes on many-core machines | [#281](https://github.com/Serendeva/Serendeva-Platform/pull/281) |
