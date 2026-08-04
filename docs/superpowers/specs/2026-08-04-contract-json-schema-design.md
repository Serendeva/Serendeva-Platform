# Cross-Repo Contract JSON Schema Pipeline — Design

**Owner:** Dimath (cross-repo contract, `packages/types`, per `AGENTS/TEAM_WORKLOAD.md` wk9-10). **Status:** approved, pending implementation plan.

## Goal

Close the last unchecked Phase-1 top-level item in `PROGRESS.md`: "Cross-repo contract: publish JSON Schema for `serendeva-ai` (CI step)". `AGENTS/REPOSITORY_MANAGEMENT.md` §6.1 requires the Zod schemas in `packages/types/src/contracts.ts` to be the **single source of truth**, compiled to language-neutral JSON Schema, and published as a versioned artifact so `serendeva-ai` generates Pydantic models from it — nobody hand-writes the payload type on either side. Today none of that pipeline exists: no generator, no `contract-check` CI step, no `publish-contracts.yml`.

## Non-goals

- **No `serendeva-ai`-side consumption.** That repo is out of scope entirely (`CLAUDE.md`: never add Python/AI code here). This task only produces the artifact; wiring `datamodel-code-generator` against it is the AI repo's job.
- **No GitHub Packages registry.** Publishing target is a GitHub Release asset on the `vX.Y.Z` tag (`gh release upload`), not an npm-style versioned package — the payload is one JSON file, not a library with semver-range consumers.
- **No new job types or payload fields.** This task only encodes what `CONTRACTS_AND_EVENTS.md` §3 already documents (plus filling 3 schemas the doc specifies but `contracts.ts` never implemented — see below). It does not add `avatar:render`/try-on or any other new contract surface.
- **No runtime consumption of the generated JSON Schema inside this repo.** It's a one-way export for `serendeva-ai`; nothing in `apps/api` reads `contracts.schema.json` back.

## Contracts.ts gap-fill (prerequisite)

`contracts.ts` is missing 3 schemas that `CONTRACTS_AND_EVENTS.md` documents, discovered while scoping this task:

- `garmentGenerate3dDataSchema` / `garmentGenerate3dResultSchema` (§3.3 — `garment:generate-3d`, Stage-1.5/flagged, but already a live `JOB_TYPES.GARMENT_GENERATE_3D` entry)
- `bodyMeasureResultSchema` (§3.4 — `bodyMeasureDataSchema` exists, its result never did)
- `avatarGenerateResultSchema` (§3.5 — same gap, data-only)

Each is added field-for-field from the doc's JSON examples, matching the existing `z.object` + exported `z.infer` type pattern already used for every neighboring schema. Publishing JSON Schema from an incomplete `contracts.ts` would silently ship a contract narrower than the registry it's supposed to mirror — exactly the drift class §6.3 exists to prevent.

## Architecture

```
packages/types/
  src/contracts.ts                    # MODIFY — add the 3 missing schemas above
  scripts/generate-contract-schema.ts # NEW — tsx script, pure: reads contracts.ts exports, writes schema/contracts.schema.json
  schema/contracts.schema.json        # NEW — generated, committed (drift sentinel for CI)
  __tests__/generate-contract-schema.spec.ts  # NEW
  package.json                        # MODIFY — add `generate:contract-schema` script + zod-to-json-schema, ajv devDep

.github/workflows/
  ci.yml                 # MODIFY — add `contract-check` step
  publish-contracts.yml  # NEW — tag-triggered, uploads the artifact to the Release
```

### `generate-contract-schema.ts`

A `tsx`-run script (same execution pattern as `packages/database/prisma/seed.ts`), not a NestJS provider — no DI, no I/O beyond one file write. It statically imports every schema/const that makes up the contract surface:

- `jobEnvelopeSchema`, `resultEnvelopeSchema`, `wsJobCompletedSchema`
- every `*DataSchema` and `*ResultSchema` (4 job types × up to 2 each, post gap-fill)
- `JOB_TYPES`, `QUEUE_NAMES`, `WS_EVENTS`, `WORKER_ERROR_CODES` — these are plain TS `const` objects/arrays, not Zod schemas, so `zod-to-json-schema` doesn't apply to them directly. Hand-built as `{ type: "string", enum: Object.values(X) }` (or the array itself for `WORKER_ERROR_CODES`) and merged into the same `schemas` map under their own keys.

Runs each through `zod-to-json-schema(schema, name)` and assembles:

```jsonc
{
  "contractVersion": "1.0.0",       // re-exported from CONTRACT_VERSION, single source of truth
  "schemas": {
    "jobEnvelope": { /* json schema */ },
    "garmentProcessData": { /* ... */ },
    "garmentProcessResult": { /* ... */ },
    // ...one entry per schema above
  }
}
```

Written to `packages/types/schema/contracts.schema.json`, pretty-printed (`JSON.stringify(doc, null, 2)`), with a trailing newline — deterministic byte-for-byte output so the CI diff check (below) doesn't false-positive on whitespace churn between local and CI Node versions.

**No `generatedAt` timestamp field.** A generated-at-runtime timestamp would make every CI run produce a diff against the committed file even when nothing changed — the entire point of committing the artifact is a stable diff target.

### `contract-check` (ci.yml)

New step after `pnpm build`, before `pnpm test` (fast, cheap, fail fast on drift before burning time on the full suite):

```yaml
- run: pnpm --filter @serendeva/types generate:contract-schema
- run: git diff --exit-code packages/types/schema/contracts.schema.json
```

A non-zero exit on the `git diff` means someone edited a Zod schema in `contracts.ts` without regenerating — the exact failure mode `REPOSITORY_MANAGEMENT.md` §6.3 names as the reason `contract-check` exists. The PR author runs the generate script locally and commits the diff to fix it.

### `publish-contracts.yml`

```yaml
on:
  push:
    tags: ['v*']
jobs:
  publish:
    steps:
      - checkout, pnpm install, pnpm --filter @serendeva/types generate:contract-schema
      - gh release upload ${{ github.ref_name }} packages/types/schema/contracts.schema.json
```

Assumes the tag's GitHub Release already exists by the time this workflow runs (created by whatever tags `main` per `REPOSITORY_MANAGEMENT.md` §7's release process — out of scope here, that process is unchanged). If the Release doesn't exist yet, `gh release upload` fails loudly rather than silently skipping — no best-effort publish.

## Error handling

- Generator throws (non-zero exit) if `zod-to-json-schema` can't represent a schema (e.g. a hypothetical future `z.custom()` or `z.function()` field) — surfaces in CI as a build failure, not a silently incomplete artifact.
- `contract-check`'s `git diff --exit-code` is the only drift detector; no separate "is this valid JSON Schema" step is needed in CI because the unit test (below) already covers structural validity on every `pnpm test` run, including the one `contract-check` itself doesn't re-run.
- `publish-contracts.yml` has no fallback path — a failed generate or failed `gh release upload` fails the workflow run visibly (GitHub Actions UI + can be alerted on), never a swallowed error.

## Testing

One Vitest unit test, `generate-contract-schema.spec.ts`: runs the generator's core function (refactored so the "build the JSON Schema document" logic is exported separately from the "write to disk" CLI entrypoint, so the test doesn't need a temp-file dance) and asserts every `zod-to-json-schema`-derived entry in `schemas` validates against the draft-07 meta-schema via `ajv` (`zod-to-json-schema`'s default target is JSON Schema draft-07 — no `target` option is passed, so this is the correct fixed draft, not a to-be-decided one). The 4 hand-built enum entries are asserted structurally instead (`type === 'string'`, `enum` is a non-empty array of strings) since they never go through the Zod conversion path. This catches a malformed schema at `pnpm test` time, independent of and before the CI `contract-check` diff step ever runs.

No e2e test — this pipeline touches no HTTP request path or runtime app code; it's a build-time/CI-time tool.

## Out-of-scope edge cases (documented, not coded here)

- Major-version contract bumps and the §6.3 rollout dance (dual-read period, deprecation) — this task ships the *mechanism* that would catch/enforce that discipline going forward, not a worked example of a breaking change.
- `serendeva-ai`'s own `contract-check` (mentioned in §6.3 as existing "in both repos") — that repo's CI is out of scope per `CLAUDE.md`.
- What happens if `gh release upload` runs against a tag whose Release was deleted/never created — treated as a hard failure (see Error handling), not auto-created here, since Release creation is owned by the existing (unmodified) release process.
