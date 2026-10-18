## Summary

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
