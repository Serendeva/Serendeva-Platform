## Summary

<!-- Open as a DRAFT while iterating, and mark it ready for review when local lint, typecheck and tests pass. CI runs on drafts too, on every push, so run the failing job's command locally before pushing a fix. -->

<!-- What does this change and why? Link the issue: Closes SEV-NNN -->

## Ownership

<!-- Name the accountable person, not only a team or GitHub handle. -->

- **PR owner:** @github-handle
- **Responsible team member:** Name (owned area)

## Type

- [ ] feat
- [ ] fix
- [ ] chore / docs / refactor
- [ ] **contract change** (touches `packages/types/contracts.ts` → also update `AGENTS/CONTRACTS_AND_EVENTS.md`, bump `CONTRACT_VERSION`, link the `serendeva-ai` issue)

## Checklist

- [ ] `PROGRESS.md` updated (ticked items / changelog)
- [ ] `docs/PULL_REQUEST_TRACKER.md` updated after GitHub assigns this PR's ID
- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass
- [ ] New endpoints have Swagger + guards + rate limits where needed
- [ ] `docs/API_REFERENCE.md` updated for any added/removed/changed endpoint (params, payloads, responses, errors)
- [ ] No consumer-private data (body metrics/photos) exposed or logged
- [ ] PR is ≤ 2000 changed lines (excluding lockfiles and generated files)
- [ ] Code follows `AGENTS/CODE_STANDARDS.md` §2 and `AGENT_GUIDELINES.md` §2.2: explicit return types on public functions, no `any`, no `!`, `readonly`, `is/has/can/should` booleans, `handle*` handlers
- [ ] UI changes: tokens and kit only (no raw colours/sizes), loading/empty/error states, light **and** dark checked, `DESIGN_SYSTEM.md` §11 ticked
- [ ] Tests assert behaviour and were seen to fail without the change; no `setTimeout` sleeps (wait for the observable condition); no flaky retries
- [ ] Mobile changes: ran on a device or Expo Go, or this PR says plainly that it was **not** run (`AGENT_GUIDELINES.md` §10)
- [ ] Anything not verified (device, screen reader, large text, real worker) is listed under "Not verified" below, not implied as done

## How it was verified

<!-- Commands run and their results. For UI: screenshots or a short recording. -->

## Not verified

<!-- Be explicit. "Nothing was run on a device" is a fine thing to write; an unstated gap is not. -->
