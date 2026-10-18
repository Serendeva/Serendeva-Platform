## Summary

<!-- What does this change and why? Link the issue: Closes SEV-NNN -->

## Type

- [ ] feat
- [ ] fix
- [ ] chore / docs / refactor
- [ ] **contract change** (touches `packages/types/contracts.ts` → also update `AGENTS/CONTRACTS_AND_EVENTS.md`, bump `CONTRACT_VERSION`, link the `serendeva-ai` issue)

## Checklist

- [ ] `PROGRESS.md` updated (ticked items / changelog)
- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass
- [ ] New endpoints have Swagger + guards + rate limits where needed
- [ ] No consumer-private data (body metrics/photos) exposed or logged
- [ ] PR is ≤ 1000 changed lines (excluding lockfiles and generated files)
