# Cross-Repo Contract JSON Schema Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `packages/types/src/contracts.ts` into the actual single source of truth `REPOSITORY_MANAGEMENT.md` §6 describes: fill 3 schemas it's missing, generate JSON Schema from all of it, catch drift in CI, and publish a versioned artifact on release tags — per `docs/superpowers/specs/2026-08-04-contract-json-schema-design.md`.

**Architecture:** A pure `buildContractSchemaDocument()` function (`packages/types/scripts/generate-contract-schema.ts`) walks every Zod schema + const-enum in `contracts.ts` and returns one JSON-serializable document; a thin CLI wrapper in the same file writes it to `packages/types/schema/contracts.schema.json` when run directly via `tsx`. `ci.yml` regenerates and `git diff --exit-code`s that committed file (drift sentinel) on every PR. A new `publish-contracts.yml` regenerates and uploads it as a GitHub Release asset on `v*` tags.

**Tech Stack:** `zod-to-json-schema` (new devDep, Zod → JSON Schema draft-07), `ajv` (new devDep, meta-schema validation in tests), `vitest` + `tsx` (both already used elsewhere in the monorepo — `apps/api`, `packages/database` respectively — added fresh to `packages/types`, which has neither today).

## Global Constraints

- TypeScript strict, no `any`, explicit return types on public/exported functions (`CLAUDE.md`).
- New Zod schemas mirror `CONTRACTS_AND_EVENTS.md`'s JSON examples field-for-field — same nullability, same field names.
- No `generatedAt` or any non-deterministic field in the generated document — the committed file must be byte-stable across runs so the CI diff check only ever flags real drift.
- `contract-check` runs after `pnpm build`, before `pnpm test`, in `ci.yml` (fail fast, cheap check before the full suite).
- `publish-contracts.yml` hard-fails (no best-effort/partial publish) if generation or `gh release upload` fails.
- No new job types, no `avatar:render`/try-on schema, no `serendeva-ai`-side changes — out of scope per the design spec's non-goals.

---

### Task 1: Fill the 3 missing contract schemas + stand up `packages/types`' test infra

**Files:**
- Modify: `packages/types/src/contracts.ts`
- Modify: `packages/types/package.json`
- Create: `packages/types/vitest.config.ts`
- Create: `packages/types/src/__tests__/contracts.spec.ts`

**Interfaces:**
- Produces (for Task 2, 3): `garmentGenerate3dDataSchema`, `garmentGenerate3dResultSchema`, `bodyMeasureResultSchema`, `avatarGenerateResultSchema` — all exported `z.object(...)` schemas from `packages/types/src/contracts.ts`, same pattern as their neighbors (`GarmentGenerate3dData`/`GarmentGenerate3dResult`/`BodyMeasureResult`/`AvatarGenerateResult` inferred types alongside each).

- [ ] **Step 1: Add `vitest` devDependency**

```bash
pnpm --filter @serendeva/types add -D vitest@^2.1.0
```

- [ ] **Step 2: Add the `test` script**

In `packages/types/package.json`, add to `"scripts"` (after `"lint"`):

```json
    "test": "vitest run",
```

- [ ] **Step 3: Create the vitest config**

Create `packages/types/vitest.config.ts`:

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts', 'scripts/**/*.spec.ts'],
  },
});
```

- [ ] **Step 4: Write the failing tests for the 3 missing schemas**

Create `packages/types/src/__tests__/contracts.spec.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import {
  avatarGenerateResultSchema,
  bodyMeasureResultSchema,
  garmentGenerate3dDataSchema,
  garmentGenerate3dResultSchema,
} from '../contracts';

describe('garmentGenerate3dDataSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.3 example', () => {
    const result = garmentGenerate3dDataSchema.parse({
      garmentId: 'gar_1',
      processedImageKey: 'users/usr_1/garments/gar_1/processed.png',
      measurements: { lengthCm: 74.0, widthCm: 54.5 },
    });
    expect(result.garmentId).toBe('gar_1');
  });
});

describe('garmentGenerate3dResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.3 example', () => {
    const result = garmentGenerate3dResultSchema.parse({
      meshKey: 'users/usr_1/garments/gar_1/model.glb',
      textureKey: 'users/usr_1/garments/gar_1/texture.jpg',
      thumbnailKey: 'users/usr_1/garments/gar_1/model-thumb.webp',
      polyCount: 12000,
      fileSizeBytes: 1848000,
    });
    expect(result.polyCount).toBe(12000);
  });
});

describe('bodyMeasureResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.4 example', () => {
    const result = bodyMeasureResultSchema.parse({
      measurements: {
        heightCm: 175.5,
        chestCm: 96.2,
        waistCm: 82.1,
        hipsCm: 98.0,
        shoulderWidthCm: 45.3,
        armLengthCm: 62.0,
        inseamCm: 79.5,
        neckCircCm: 38.0,
      },
      confidence: 0.83,
      bodyType: 'MESOMORPH',
      photosDeleted: true,
    });
    expect(result.bodyType).toBe('MESOMORPH');
  });

  it('accepts a null bodyType', () => {
    const result = bodyMeasureResultSchema.parse({
      measurements: {
        heightCm: 175.5,
        chestCm: 96.2,
        waistCm: 82.1,
        hipsCm: 98.0,
        shoulderWidthCm: 45.3,
        armLengthCm: 62.0,
        inseamCm: 79.5,
        neckCircCm: 38.0,
      },
      confidence: 0.83,
      bodyType: null,
      photosDeleted: true,
    });
    expect(result.bodyType).toBeNull();
  });
});

describe('avatarGenerateResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.5 example', () => {
    const result = avatarGenerateResultSchema.parse({
      meshKey: 'users/usr_1/avatar/avt_1/model.glb',
      thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
      polyCount: 15000,
      fileSizeBytes: 2400000,
      photosDeleted: true,
    });
    expect(result.fileSizeBytes).toBe(2400000);
  });
});
```

- [ ] **Step 5: Run the tests to verify they fail**

Run: `pnpm --filter @serendeva/types test`
Expected: FAIL — `garmentGenerate3dDataSchema` etc. are not exported members of `../contracts`.

- [ ] **Step 6: Implement the 3 missing schemas**

In `packages/types/src/contracts.ts`, insert after `bodyMeasureDataSchema`'s type export (after line 97, before `avatarGenerateDataSchema`):

```typescript
export const garmentGenerate3dDataSchema = z.object({
  garmentId: z.string(),
  processedImageKey: z.string(),
  measurements: z.object({ lengthCm: z.number(), widthCm: z.number() }),
});
export type GarmentGenerate3dData = z.infer<typeof garmentGenerate3dDataSchema>;
```

Insert after `garmentProcessResultSchema`'s type export (after line 152, before `outfitRecommendResultSchema`):

```typescript
export const garmentGenerate3dResultSchema = z.object({
  meshKey: z.string(),
  textureKey: z.string(),
  thumbnailKey: z.string(),
  polyCount: z.number().int().positive(),
  fileSizeBytes: z.number().int().positive(),
});
export type GarmentGenerate3dResult = z.infer<typeof garmentGenerate3dResultSchema>;

export const bodyMeasureResultSchema = z.object({
  measurements: z.object({
    heightCm: z.number(),
    chestCm: z.number(),
    waistCm: z.number(),
    hipsCm: z.number(),
    shoulderWidthCm: z.number(),
    armLengthCm: z.number(),
    inseamCm: z.number(),
    neckCircCm: z.number(),
  }),
  confidence: z.number().min(0).max(1),
  bodyType: z.string().nullable(),
  photosDeleted: z.boolean(),
});
export type BodyMeasureResult = z.infer<typeof bodyMeasureResultSchema>;
```

And after `avatarGenerateDataSchema`'s type export (after line 105, before `outfitRecommendDataSchema`):

```typescript
export const avatarGenerateResultSchema = z.object({
  meshKey: z.string(),
  thumbnailKey: z.string(),
  polyCount: z.number().int().positive(),
  fileSizeBytes: z.number().int().positive(),
  photosDeleted: z.boolean(),
});
export type AvatarGenerateResult = z.infer<typeof avatarGenerateResultSchema>;
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `pnpm --filter @serendeva/types test`
Expected: PASS (6 tests).

- [ ] **Step 8: Typecheck**

Run: `pnpm --filter @serendeva/types typecheck`
Expected: clean.

- [ ] **Step 9: Commit**

```bash
git add packages/types/package.json pnpm-lock.yaml packages/types/vitest.config.ts packages/types/src/contracts.ts packages/types/src/__tests__/contracts.spec.ts
git commit -m "feat(types): fill missing garment:generate-3d/body:measure/avatar:generate result schemas"
```

---

### Task 2: Generator script — `buildContractSchemaDocument()` + CLI

**Files:**
- Create: `packages/types/scripts/generate-contract-schema.ts`
- Modify: `packages/types/package.json`
- Modify: `turbo.json`
- Modify: `package.json` (root)

**Interfaces:**
- Consumes (from Task 1): `garmentGenerate3dDataSchema`, `garmentGenerate3dResultSchema`, `bodyMeasureResultSchema`, `avatarGenerateResultSchema`, plus the pre-existing `CONTRACT_VERSION`, `JOB_TYPES`, `QUEUE_NAMES`, `WS_EVENTS`, `WORKER_ERROR_CODES`, `jobEnvelopeSchema`, `resultEnvelopeSchema`, `wsJobCompletedSchema`, `garmentProcessDataSchema`, `garmentProcessResultSchema`, `bodyMeasureDataSchema`, `avatarGenerateDataSchema`, `outfitRecommendDataSchema`, `outfitRecommendResultSchema` — all from `../src/contracts`.
- Produces (for Task 3, 4): `export function buildContractSchemaDocument(): ContractSchemaDocument` where `interface ContractSchemaDocument { contractVersion: string; schemas: Record<string, object> }`, plus a `require.main === module` CLI entrypoint that writes `packages/types/schema/contracts.schema.json`.

- [ ] **Step 1: Add `zod-to-json-schema` and `tsx` devDependencies**

```bash
pnpm --filter @serendeva/types add -D zod-to-json-schema@^3.25.0 tsx@^4.19.1
```

- [ ] **Step 2: Write the generator**

Create `packages/types/scripts/generate-contract-schema.ts`:

```typescript
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  WS_EVENTS,
  WORKER_ERROR_CODES,
  jobEnvelopeSchema,
  resultEnvelopeSchema,
  wsJobCompletedSchema,
  garmentProcessDataSchema,
  garmentProcessResultSchema,
  garmentGenerate3dDataSchema,
  garmentGenerate3dResultSchema,
  bodyMeasureDataSchema,
  bodyMeasureResultSchema,
  avatarGenerateDataSchema,
  avatarGenerateResultSchema,
  outfitRecommendDataSchema,
  outfitRecommendResultSchema,
} from '../src/contracts';

export interface ContractSchemaDocument {
  contractVersion: string;
  schemas: Record<string, object>;
}

function stringEnumSchema(values: readonly string[]): object {
  return { type: 'string', enum: [...values] };
}

export function buildContractSchemaDocument(): ContractSchemaDocument {
  return {
    contractVersion: CONTRACT_VERSION,
    schemas: {
      jobEnvelope: zodToJsonSchema(jobEnvelopeSchema),
      resultEnvelope: zodToJsonSchema(resultEnvelopeSchema),
      wsJobCompleted: zodToJsonSchema(wsJobCompletedSchema),
      garmentProcessData: zodToJsonSchema(garmentProcessDataSchema),
      garmentProcessResult: zodToJsonSchema(garmentProcessResultSchema),
      garmentGenerate3dData: zodToJsonSchema(garmentGenerate3dDataSchema),
      garmentGenerate3dResult: zodToJsonSchema(garmentGenerate3dResultSchema),
      bodyMeasureData: zodToJsonSchema(bodyMeasureDataSchema),
      bodyMeasureResult: zodToJsonSchema(bodyMeasureResultSchema),
      avatarGenerateData: zodToJsonSchema(avatarGenerateDataSchema),
      avatarGenerateResult: zodToJsonSchema(avatarGenerateResultSchema),
      outfitRecommendData: zodToJsonSchema(outfitRecommendDataSchema),
      outfitRecommendResult: zodToJsonSchema(outfitRecommendResultSchema),
      jobTypes: stringEnumSchema(Object.values(JOB_TYPES)),
      queueNames: stringEnumSchema(Object.values(QUEUE_NAMES)),
      wsEvents: stringEnumSchema(Object.values(WS_EVENTS)),
      workerErrorCodes: stringEnumSchema(WORKER_ERROR_CODES),
    },
  };
}

async function main(): Promise<void> {
  const doc = buildContractSchemaDocument();
  const outPath = join(__dirname, '..', 'schema', 'contracts.schema.json');
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf-8');
  // eslint-disable-next-line no-console
  console.log(`Wrote ${outPath}`);
}

if (require.main === module) {
  void main();
}
```

- [ ] **Step 3: Add the `generate:contract-schema` script**

In `packages/types/package.json`, add to `"scripts"` (after `"test"`):

```json
    "generate:contract-schema": "tsx scripts/generate-contract-schema.ts",
```

- [ ] **Step 4: Register the task in `turbo.json`**

In root `turbo.json`, add to `"tasks"` (after `"db:seed"`), matching the `cache: false` treatment `db:generate` already gets since this writes a file the task itself doesn't declare as a cacheable output source:

```json
    "generate:contract-schema": {
      "cache": false
    }
```

- [ ] **Step 5: Add the root convenience script**

In root `package.json`, add to `"scripts"` (after `"db:seed"`), matching the `db:generate` pattern:

```json
    "generate:contract-schema": "turbo run generate:contract-schema --filter=@serendeva/types",
```

- [ ] **Step 6: Run it and eyeball the output**

Run: `pnpm --filter @serendeva/types generate:contract-schema`
Expected: prints `Wrote .../packages/types/schema/contracts.schema.json`; the file exists and is valid JSON (`node -e "JSON.parse(require('fs').readFileSync('packages/types/schema/contracts.schema.json','utf-8'))"` exits 0).

- [ ] **Step 7: Typecheck**

Run: `pnpm --filter @serendeva/types typecheck`
Expected: clean (this only checks `src/**/*` per `packages/types/tsconfig.json` — `scripts/` isn't in `include`, matching the existing precedent of `packages/database/prisma/seed.ts` also living outside its package's `rootDir`/`include`).

- [ ] **Step 8: Commit**

```bash
git add packages/types/package.json pnpm-lock.yaml packages/types/scripts/generate-contract-schema.ts turbo.json package.json
git commit -m "feat(types): add contract JSON Schema generator script"
```

---

### Task 3: Generator unit test — meta-schema validation

**Files:**
- Create: `packages/types/scripts/__tests__/generate-contract-schema.spec.ts`
- Modify: `packages/types/package.json`

**Interfaces:**
- Consumes (from Task 2): `buildContractSchemaDocument(): ContractSchemaDocument`, `ContractSchemaDocument` from `../generate-contract-schema`.

- [ ] **Step 1: Add the `ajv` devDependency**

```bash
pnpm --filter @serendeva/types add -D ajv@^8.20.0
```

- [ ] **Step 2: Write the failing test**

Create `packages/types/scripts/__tests__/generate-contract-schema.spec.ts`:

```typescript
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { buildContractSchemaDocument } from '../generate-contract-schema';

const HAND_BUILT_ENUM_KEYS = ['jobTypes', 'queueNames', 'wsEvents', 'workerErrorCodes'];

describe('buildContractSchemaDocument', () => {
  const doc = buildContractSchemaDocument();

  it('carries the current contract version', () => {
    expect(doc.contractVersion).toBe('1.0.0');
  });

  it('every zod-derived schema is a structurally valid draft-07 JSON Schema', () => {
    const ajv = new Ajv({ strict: false });
    for (const [key, schema] of Object.entries(doc.schemas)) {
      if (HAND_BUILT_ENUM_KEYS.includes(key)) continue;
      expect(ajv.validateSchema(schema), `schema "${key}" failed meta-schema validation`).toBe(
        true,
      );
    }
  });

  it('every hand-built enum schema is a non-empty string enum', () => {
    for (const key of HAND_BUILT_ENUM_KEYS) {
      const schema = doc.schemas[key] as { type: string; enum: unknown[] };
      expect(schema.type).toBe('string');
      expect(Array.isArray(schema.enum)).toBe(true);
      expect(schema.enum.length).toBeGreaterThan(0);
    }
  });

  it('is deterministic across calls (no timestamps or random ids)', () => {
    const first = JSON.stringify(buildContractSchemaDocument());
    const second = JSON.stringify(buildContractSchemaDocument());
    expect(first).toBe(second);
  });
});
```

- [ ] **Step 3: Run the test**

`buildContractSchemaDocument()` already exists from Task 2, so there's no red step here — this test is a correctness check on already-built code, not new behavior. Run it once and confirm it's green:

Run: `pnpm --filter @serendeva/types test`
Expected: PASS (4 tests in this file; 10 total across the package). If it fails, the failure is real — fix `generate-contract-schema.ts` (Task 2) or the schema definitions (Task 1), not this test.

- [ ] **Step 4: Commit**

```bash
git add packages/types/package.json pnpm-lock.yaml packages/types/scripts/__tests__/generate-contract-schema.spec.ts
git commit -m "test(types): validate generated contract schemas against JSON Schema meta-schema"
```

---

### Task 4: Commit the generated artifact + wire `contract-check` into `ci.yml`

**Files:**
- Create: `packages/types/schema/contracts.schema.json` (generated, not hand-written)
- Modify: `.github/workflows/ci.yml`

**Interfaces:** None — this task wires existing pieces (Tasks 1-3) into CI; no new exported code.

- [ ] **Step 1: Generate and stage the artifact**

```bash
pnpm --filter @serendeva/types generate:contract-schema
git add packages/types/schema/contracts.schema.json
```

- [ ] **Step 2: Add the `contract-check` step to `ci.yml`**

In `.github/workflows/ci.yml`, insert between the existing `- run: pnpm build` and `- run: pnpm test` steps:

```yaml
      - run: pnpm build
      - name: contract-check
        run: |
          pnpm --filter @serendeva/types generate:contract-schema
          git diff --exit-code packages/types/schema/contracts.schema.json
      - run: pnpm test
```

- [ ] **Step 3: Verify the YAML parses**

Run: `node_modules/.bin/js-yaml .github/workflows/ci.yml`
Expected: prints the parsed document (no error) — confirms no YAML syntax mistake in the inserted block.

- [ ] **Step 4: Verify the diff check actually catches drift (manual sanity check, not a permanent test)**

Run:
```bash
echo "// drift" >> packages/types/src/contracts.ts
pnpm --filter @serendeva/types generate:contract-schema
git diff --exit-code packages/types/schema/contracts.schema.json; echo "exit code: $?"
```
Expected: `exit code: 0` — a comment-only change doesn't alter the generated schema (comments aren't part of the AST the Zod schemas build at runtime), proving the diff check is comparing schema *shape*, not source text. Then revert:
```bash
git checkout -- packages/types/src/contracts.ts
```

- [ ] **Step 5: Run the full local verification the CI step will run**

Run: `pnpm --filter @serendeva/types generate:contract-schema && git diff --exit-code packages/types/schema/contracts.schema.json`
Expected: exit 0, no diff — the committed artifact from Step 1 is already current.

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/ci.yml packages/types/schema/contracts.schema.json
git commit -m "ci: add contract-check step, commit generated contract JSON Schema"
```

---

### Task 5: `publish-contracts.yml` — tag-triggered Release asset upload

**Files:**
- Create: `.github/workflows/publish-contracts.yml`

**Interfaces:** None — terminal task, consumes the `generate:contract-schema` script from Task 2 only via shell invocation, no TS interface.

- [ ] **Step 1: Write the workflow**

Create `.github/workflows/publish-contracts.yml`:

```yaml
name: Publish Contract Schema

on:
  push:
    tags: ['v*']

permissions:
  contents: write

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: pnpm/action-setup@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter @serendeva/types generate:contract-schema
      - name: Upload contract schema to the release
        env:
          GH_TOKEN: ${{ github.token }}
        run: gh release upload "${{ github.ref_name }}" packages/types/schema/contracts.schema.json --clobber
```

- [ ] **Step 2: Verify the YAML parses**

Run: `node_modules/.bin/js-yaml .github/workflows/publish-contracts.yml`
Expected: prints the parsed document, no error.

- [ ] **Step 3: Verify the generate step it depends on still works standalone**

Run: `pnpm install --frozen-lockfile && pnpm --filter @serendeva/types generate:contract-schema`
Expected: exit 0 — this is the same sequence the workflow runs before the `gh release upload` step, confirmed working outside CI.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/publish-contracts.yml
git commit -m "ci: publish contract JSON Schema as a release asset on version tags"
```

---

### Task 6: Full-suite verification + `PROGRESS.md`

**Files:**
- Modify: `PROGRESS.md`

**Interfaces:** None.

- [ ] **Step 1: Run the full root verification suite**

Run: `pnpm lint && pnpm typecheck && pnpm build && pnpm test`
Expected: all green, including the new `@serendeva/types` test suite (10 tests: 6 from Task 1 + 4 from Task 3).

- [ ] **Step 2: Tick the `PROGRESS.md` box**

In `PROGRESS.md`, change:

```markdown
- [ ] Cross-repo contract: publish JSON Schema for `serendeva-ai` (CI step)
```

to:

```markdown
- [x] Cross-repo contract: publish JSON Schema for `serendeva-ai` (CI step)
```

Add a dated Changelog entry (below the most recent 2026-08-02 entries, matching the existing entry style/verbosity):

```markdown
- **2026-08-04:** **Cross-repo contract JSON Schema pipeline done.** Filled 3 schemas `contracts.ts` was missing vs `CONTRACTS_AND_EVENTS.md` (`garment:generate-3d` data+result, `body:measure` result, `avatar:generate` result). Added `packages/types/scripts/generate-contract-schema.ts` (`buildContractSchemaDocument()`, `zod-to-json-schema`) producing `packages/types/schema/contracts.schema.json`, committed and drift-checked in `ci.yml`'s new `contract-check` step (`git diff --exit-code` after regenerating). `publish-contracts.yml` uploads the artifact to the GitHub Release on `v*` tags for `serendeva-ai` to consume via `gh release download`. 10 new tests (6 schema-parse + 4 generator/meta-schema), typecheck/lint/build/test all green. No `serendeva-ai`-side changes (out of scope, separate repo).
```

- [ ] **Step 3: Commit**

```bash
git add PROGRESS.md
git commit -m "docs(progress): close cross-repo contract JSON Schema pipeline"
```
