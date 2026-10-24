# Learning Progress

## Nest modules and dependency injection
- Introduced (AI explained): providers/imports/exports as "boxes"; a provider is visible to another module only if exported; unit tests with mocks skip DI resolution, so a module-graph test is needed.
- Demonstrated understanding: learner proposed grouping realtime pieces in the notification module (correct); said "import the jobservice" (partly right: missed that the exporting module must export it).
- Needs reinforcement: import = module, not service; export is required on the provider side.

## Domain events and transaction timing (job.ended)
- Introduced (AI explained): emit after commit (listener must read final row; rollback must not leak an event); try/catch so a listener failure can't fail a committed result; nullable ProcessingJob.userId so ownerless jobs are skipped (room "user:" would be wrong).
- Demonstrated understanding: learner reasoned that job.ended fires after the transaction and for both COMPLETED and FAILED; asked for each design detail to be explained one by one before authorizing.
- Needs reinforcement: how the existing two guards (terminal check, count===0) already give exactly-once emit; learner did not answer that part.

## Race-safe change reporting (reaper)
- Introduced (AI explained): what a reaper is (cleanup of jobs that never finish; here lazy, runs on next request); TOCTOU between find and update; "the write that wins must report what it changed" (updateManyAndReturn); re-read-after-update is not safe with overlapping sweeps.
- Demonstrated understanding: learner picked updateManyAndReturn (correct choice); reason given was speed (2 queries), AI added that correctness is the main reason and a single query suffices.
- Needs reinforcement: ordering of emit vs queue removal (not answered); why the conditional update gives exactly-once under overlapping sweeps.

## End-to-end testing of realtime (negative assertions)
- Introduced (AI explained): positive control for "did NOT receive" assertions; why a valid token does not prove routing (auth vs room routing are separate layers); mutation check (break code on purpose, confirm the test fails).
- Demonstrated understanding: learner proposed the right test sequence (connect socket, trigger request, wait for message).
- Needs reinforcement: confused token (identity at connect) with proving a job belongs to a user; routing is by room membership. Revisit when covering rooms/expiry (part B).

## Controlling time and inputs in tests
- Introduced (AI explained): the gateway reads `exp` from the presented token (not server config), so a test can mint a short-lived token instead of changing server settings; mutation checks per guarantee.
- Demonstrated understanding: learner proposed shortening expiry on the server to avoid a 15-minute wait (right instinct: control the time input); AI showed the narrower option (mint the token) and learner chose to proceed with it.

## Documenting a contract
- Introduced (AI explained): a protocol with no REST endpoints still has an "interface" (connect URL + auth, events pushed, failure/refusal behaviour, constraints, recovery); a doc must state what clients must do (Socket.io does not auto-reconnect after a server-initiated disconnect); a doc must not claim behaviour the client doesn't implement (found mobile gap).
- Demonstrated understanding: learner listed endpoints, payloads, responses and constraints as the content a mobile developer needs.
- Needs reinforcement: recovery/reconnect as part of the contract (learner did not name it).

## Review, CI and merge workflow
- Introduced (AI explained): independent review as a skeptical second reader; triaging findings (fix / document / separate PR); merge vs rebase with unrelated uncommitted work; waiting for CI before merging; squash merge to match repo history.
- Demonstrated understanding: learner asked to fix the reviewer's findings (correct instinct).

## Mobile wiring session (2026-10-23)
- Introduced (AI explained): a test double (the Jest fake backend) vs the real routes; stacked PRs (each PR's base is the previous branch, retarget when it merges); why a secret in a deep link needs verified HTTPS links (a custom URL scheme can be claimed by another app); "mutation check" used per feature (break the code on purpose, confirm the test fails).
- Decisions made by the learner: explicit "Save look" before trying a look on; web pages and app links both for emailed reset/verify links; datetimepicker dependency approved; AI may build Dilma's and Umaya's lanes, mobile first.
- Pending: choose `WEB_HOST`; web pages and `.well-known` files for verified links (web, later).

## Push notifications (2026-10-23)
- Introduced (AI explained): a push token is a credential (whoever holds it can push to that phone) so it is sent in a body, never a URL, and never logged; a token belongs to one account at a time (registering moves it); why the app must not ask for permission at launch; a "positive control" in a test (assert a negative only after something that must happen has happened) and why `emitAsync` beats a sleep; why a lock-screen message must be generic.
- Decisions made by the learner: Push notifications chosen as the next mobile item (this approves the `expo-notifications` dependency). Open for the learner: do the session-binding follow-up (`sid` in the access JWT)? Keep `PUSH_ENABLED` off until the AI worker exists?
- Needs reinforcement: the three accepted security limits (no session binding, token moves without proof, 15-minute window after a reset) are the learner's call; they have not yet answered.

## Integration and live smoke (2026-10-23)
- Introduced (AI explained): why a test double can agree with the docs and still lie (so the real app was run against the real API); a read that races a write (snapshot older than another transaction's commit, so a second look after the claim); why a screen that is always registered must be replaced, not pushed over; test isolation on a shared queue (a prefix per file); a positive-control mindset for "did not happen" checks.
- Decisions pending for the learner: review `develop-mobile` by hand, then say when to merge it into develop (large-PR label or direct merge); whether the web session work (sign-out, renewal, guard) should be the next PR; whether to keep the live smoke harness as a repo tool.

## Mobile + backend completion run (2026-10-23)
- Requirement (learner): add the missing mobile screens and wire them to the backend; keep AGENTS/ standards.
- Gap analysis done by AI (screens with no endpoint use, endpoints with no screen). Scope chosen by the learner: A Account & body (edit profile, change password, body measurements, avatar from measurements); B Preferences + onboarding (`/users/me/preferences`, style quiz, first-run flow); C Activity + wardrobe depth (`GET /jobs` screen with retry, garment edit, search/sort, `/wardrobe/analysis` insights); D Plan outfit for event (`/schedule`); plus Google Sign-In (dependency approved). Branch base: `develop-mobile`.
- Pending: Build checkpoint on the first backend design (preferences storage/validation); order of batches; change-password design (learner to reason: proof of identity, current vs other sessions, push tokens, brute force, Google-only accounts). No code written yet.
- Decided by learner: Google Sign-In uses the NATIVE module `@react-native-google-signin/google-signin` (in-app sign-in and account creation, no browser flow); dependency approved; needs dev-client rebuild and Google client IDs from the learner. Batch order A, B, C, D, Google.
- Design CONFIRMED by learner (2026-10-23, AI proposed at learner's request): `POST /auth/change-password` {currentPassword,newPassword}: ReauthService.confirm (403 REAUTH_FAILED, shared backoff), throttle 5/h, new != current, revoke all refresh families + return fresh token pair, reuse PASSWORD_RESET_EVENT (push tokens dropped; app re-registers caller's phone), Google-only account gets 403 REAUTH_FAILED, `hasPassword` added to GET /users/me, AuthEvent PASSWORD_CHANGE, "password changed" notice email. Open for learner: separate backoff counter? Awaiting Implementation checkpoint approval.
- Implemented (2026-10-23): A1 `POST /auth/change-password` (commit 8004b64) and A2 mobile account screens (dbeecef), reviewed by AI, tests green; local commits only, nothing pushed. Learner said "continue until you hit the limit", so batches B, C, D and Google run on AI-proposed designs; each design call is listed in the PROGRESS.md changelog line for the learner to review. Learner's own reasoning on the preferences design (B) was not given: AI proposal = `GET/PUT /users/me/preferences` over the two existing UserPreference keys, partial update, Zod-validated against the garment style enum and hex colours, empty list deletes the row, recommendation cache invalidated by input hash.
- Done (2026-10-23): C1 wardrobe search/sort + `GET /wardrobe/analysis` (API only; mobile side of C and batch D plus native Google Sign-In NOT built, learner stopped mobile work). PR #79 (5 commits, ~10k lines) merged into develop-mobile at the learner's choice "merge without label" (size check red, all other CI green). PR #80 develop-mobile -> develop opened, not merged. Learner reported backend start-up bugs without details; not reproduced (API boots on a free port; port 3001 held by a long-running `nest start --watch`; dev DB has the PASSWORD_CHANGE enum migration applied, so a branch without it shows drift). Awaiting the exact error.
- Done (2026-10-23): dev start-up fix. Root cause of the learner's "backend won't start": `pnpm dev` aborted all tasks when a Metro was already running on :8081 (turbo stops everything when one persistent task fails). PR #81 merged into develop-mobile; stale `nest start --watch` on :3001 was killed at the learner's request. PR #80 (develop-mobile -> develop) still open, not merged. Not fixed: web gaps (sign-out, token renewal, guard, catalog links, favicon, reset/verify pages), mobile C/D batches, native Google Sign-In.
- Done (2026-10-23): PR #80 develop-mobile -> develop merged (0e851b1) at the learner's request, size check red, all else green. Learner now wants to focus on backend development again.
- Backend queue chosen by learner (2026-10-23), in order: Schedule API; Data export + body-metrics detect; Ops (deploy workflows, nightly pg_dump->R2, Sentry); Security + e2e audit. Designs are AI proposals (learner said continue autonomously); each recorded in the PROGRESS.md changelog line. Uncommitted `react-native-web` change in apps/mobile/package.json + pnpm-lock.yaml belongs to the learner: never stage it.
- Done: schedule API PR #82 merged into develop (squash). Data export agent running on feature/SEV-0-data-export.
- Done: data export PRs #83 (merge) and #84 (squash) merged into develop. CI caught a stale contracts.schema.json (run `pnpm --filter @serendeva/types generate:contract-schema` whenever contracts.ts changes). Next: ops (needs learner decisions: Sentry dependency, deploy target).
- Backups built+committed locally on chore/SEV-0-ops-backups-deploy; NOT pushed (CI minutes at 90%: draft PRs only run the old ci.yml until #85 merges). Sentry agent still running in ../serendeva-sentry. CI-savings draft PR #85 waits for the learner to say when to spend ~20 min.
- Security/e2e audit committed locally (chore/SEV-0-security-e2e-audit in ../serendeva-audit). HIGH open: LoggerEmailService logs reset/verify tokens - release blocker until Resend adapter. Three local branches/worktrees unpushed (backups, sentry, audit); #85 draft CI-savings awaiting learner's go.
- 2026-10-24: PR #85 (CI savings + backups + Sentry + audit) merged into develop (34d5b79); develop-mobile fast-forwarded to the same commit (no CI). Actions minutes 1875/2000. Month-end done. Open: LoggerEmailService logs tokens in prod (blocker), backup bucket/token/passphrase, /docs in prod, mobile C/D batches + native Google sign-in not built, web gaps.

## Body photo scan: POST /users/me/body-metrics/detect (2026-10-24)
- Requirement (learner): "go ahead and implement the system" for the next queue item (body-metrics detect), covering all edge cases and teaching along the way. The learner gave no design of their own at the Build checkpoint; every design call below is an AI proposal, listed in the PROGRESS.md changelog for review.
- Introduced (AI explained): claim-before-upload (the job row is created first so it is both the concurrency guard and the owner of every photo); a partial unique index as an atomic "one at a time" lock (terminal rows fall out of it); a lazy reaper (a lost job must not hold the lock until the nightly sweep) and why one conditional UPDATE both decides and reports; a result handler must never throw (a throw rolls back the terminal transition and the job sticks), so an unusable result turns into FAILED inside the same transaction; never trust the worker (bounds, confidence, re-read consent, account gone); keep raw measurements off the 30-day job row; delete photos on every job end, not only on the worker's word; cancel in-flight work first when its output is no longer wanted; mutation checks (13 mutations, each caught).
- Decisions made by the learner: none specific (blanket "go ahead"). Pending for the learner to review: the seven AI design calls (NONE refused, 0.5 confidence floor, all-or-nothing bounds, manual save during a scan is overwritten, cancel on revoke/delete, bodyType dropped, saved height sent as declaredHeightCm).
- Needs reinforcement: why the partial unique index (not a read-then-write check) is what makes a double tap safe; why cancel-then-delete order matters. Not yet answered by the learner.
- Status: implemented, verified (lint, typecheck, 2050 API tests, 27 e2e), uncommitted on branch feature/SEV-0-body-metrics-detect; not pushed (CI minutes).
