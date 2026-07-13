---
name: Contract change
about: A change to the cross-repo contract (packages/types/contracts.ts)
labels: 'type:chore, area:contracts, cross-repo'
---

> Contract changes affect **serendeva-ai**. Additive-only is strongly preferred.

## What changes (payload / result / event / enum)

## Version bump
- [ ] Additive → minor
- [ ] Breaking → major (requires the two-repo rollout dance)

## Checklist
- [ ] `CONTRACT_VERSION` bumped in `packages/types/contracts.ts`
- [ ] `AGENTS/CONTRACTS_AND_EVENTS.md` registry updated in the same PR
- [ ] Sibling `serendeva-ai` issue linked: #
- [ ] `contract-check` CI passes in both repos
