# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current State

**The monorepo is being scaffolded (Phase 0).** `PROGRESS.md` at the repo root is the **source of truth for what actually exists right now** vs. what is still planned — read it first, and **keep it current** (tick boxes only when done *and* verified, add a dated Changelog line). The `AGENTS/` docs describe the *intended* end state; where reality and docs differ, `PROGRESS.md` says where we are. When building, bootstrap from the specs in `AGENTS/` and follow the layer order in `PROGRESS.md`. Read the relevant `AGENTS/*.md` before scaffolding anything.

## Authoritative Documentation

`AGENTS/` holds the full, detailed specs. This CLAUDE.md is a pointer + the rules most easily violated. When there is any doubt, the `AGENTS/` docs win:

| Topic | File |
|---|---|
| Vision, roadmap, feature scope | `AGENTS/PROJECT_IDEA.md` |
| Service topology, data flows, module layout | `AGENTS/SYSTEM_ARCHITECTURE.md` |
| Justified tech choices, infra/cost | `AGENTS/TECH_STACK.md` |
| Conventions, patterns, testing, git | `AGENTS/CODE_STANDARDS.md` |
| Auth, RBAC, data protection | `AGENTS/SECURITY.md` |
| Monorepo directory layout (full trees) | `AGENTS/FOLDER_STRUCTURE.md` |
| Prisma schema & entity relationships | `AGENTS/DATABASE_SCHEMA.md` |
| REST endpoint contracts & error codes (design intent) | `AGENTS/API_DESIGN.md` |
| **Implemented endpoints — params, payloads, responses, errors** (kept in sync by a test) | `docs/API_REFERENCE.md` |
| Multi-repo topology, branching, releases, cross-repo contract | `AGENTS/REPOSITORY_MANAGEMENT.md` |
| **Canonical name/payload registry** — queues, job types, payload & result envelopes, WS events, R2 key scheme, Redis namespaces | `AGENTS/CONTRACTS_AND_EVENTS.md` |
| Latency budgets, health/observability, job failure handling, quotas, caching, provider gotchas, DR | `AGENTS/OPERATIONS_AND_RELIABILITY.md` |
| Data retention, transient body photos, upload sanitization, account deletion, DB↔R2 consistency, anonymization | `AGENTS/DATA_LIFECYCLE.md` |
| **UI/UX — design system, tokens, components, copy, a11y** (read before ANY UI work) | `AGENTS/DESIGN_SYSTEM.md` |
| Agent working rules (also see below) | `AGENTS/AGENT_GUIDELINES.md` |

## The Two-Repo Boundary (most important architectural fact)

Séréndeva spans **two independently deployable repositories** that share **no code** — they communicate only through **Upstash Redis (BullMQ queue)**, **Cloudflare R2 (object storage)**, and a **versioned contract schema**:

- **`serendeva-platform`** (this repo) — TypeScript Turborepo: NestJS API, Next.js web (marketing landing page and the vendor portal, for vendors only; general users use the mobile app), Expo (prebuild, New Architecture) React Native mobile, shared packages. Deploys to Droplet A.
- **`serendeva-ai`** (separate repo/host) — **all** Python/AI code: the CV/3D **worker** *and* the **FIM** (Fashion Intelligence Model). Deploys to Droplet B.

Consequences you must respect:
- **Never add Python or AI/ML code to this repo.** Here you only *enqueue* BullMQ jobs and *consume* their results (via BullMQ `QueueEvents` or a signed `POST /internal/jobs/:id/callback`).
- The **cross-repo contract** (BullMQ job payloads, callback bodies, shared enums) is authored **once** as Zod schemas in `packages/types` (`contracts.ts`), compiled to JSON Schema in CI, and consumed by `serendeva-ai` as generated Pydantic. **Never change a job payload shape without versioning the contract** — a mismatch is a silent cross-host runtime failure. Additive-only changes are strongly preferred; every payload carries a `contractVersion`. See `AGENTS/REPOSITORY_MANAGEMENT.md` §6.
- Heavy work (3D generation, AI inference, background removal) is **always** enqueued to BullMQ — never run synchronously in an API request.
- MVP AI worker runs **CPU-only**; GPU is a Stage-2, on-demand (burst/serverless) upgrade, never a 24/7 GPU droplet.

## Commands

> These are the *planned* root scripts (from `AGENTS/FOLDER_STRUCTURE.md` §7). Package manager is **pnpm**; task runner is **Turborepo**. They will not run until the monorepo is scaffolded.

```bash
pnpm dev                 # turbo run dev — all apps in watch mode
pnpm build               # turbo run build
pnpm lint                # turbo run lint
pnpm test                # turbo run test
pnpm format              # prettier --write .
pnpm db:generate         # prisma generate (@serendeva/database)
pnpm db:migrate          # prisma migrate (@serendeva/database)
pnpm db:seed             # seed the database
```

Scope a task to one workspace with Turbo's filter, e.g. `pnpm test --filter=@serendeva/api`. Testing is **Vitest** (unit/integration) + **Playwright** (web E2E); run a single test with Vitest's `-t "<name>"` / path argument. NestJS modules keep tests in `__tests__/` (`*.spec.ts`); API E2E lives in `apps/api/test/` (`*.e2e-spec.ts`).

Adding a Prisma model: edit `packages/database/prisma/schema.prisma` → `npx prisma migrate dev --name <descriptive>` → add matching TS interface **and** Zod schema to `@serendeva/types`.

## Non-Obvious Rules (frequently violated)

These are the ones easy to get wrong; the full set is in `AGENTS/AGENT_GUIDELINES.md` §2 and `AGENTS/CODE_STANDARDS.md`.

- **Track progress:** `PROGRESS.md` is the living tracker. Before starting, find the next unchecked item there; after finishing a unit of work, tick its box (only when verified) and add a dated Changelog line. Don't let it drift from reality.
- **Layering:** `controller → service → repository`. Controllers are **thin** (HTTP only) — no business logic, no direct Prisma calls in controllers.
- **No cross-app imports.** `apps/*` never import from each other; share via `@serendeva/*` packages. Shared types live **only** in `@serendeva/types` — never duplicate a type.
- **Data isolation:** body metrics / measurements / photos are consumer-private. **Never** expose them to vendor/B2B APIs, and **never** log them (or passwords/tokens).
- **Prisma only** — no raw SQL in application code (sole carve-out: hand-written SQL *inside migration files* for CHECK constraints / functional indexes, per `AGENTS/DATA_LIFECYCLE.md` §7). Use `select` to fetch only needed fields; paginate every list endpoint (max 100/page).
- **Store R2 object keys in the DB, never URLs** — signed URLs (1 h expiry) are minted in response DTOs; job payloads carry keys too. Money is `Decimal`, never `Float`. Every uploaded image is magic-byte-checked and `sharp`-re-encoded (strips EXIF/GPS) before storage; the DB record is created *before* the R2 upload.
- **Body photos are transient** — only ever under `tmp/body-photos/` (auto-deleted); no schema column may reference them.
- **UI uses the design system:** read `AGENTS/DESIGN_SYSTEM.md` §0 first. Tokens from `@serendeva/ui` only (no hardcoded colours/fonts/spacing), kit components only, all states (loading/empty/error), light + dark, WCAG 2.2 AA, async jobs via the `JobStatus` pattern. Finish with its §11 checklist.
- **Names come from the registry** — queue names, job types (`garment:process`), WS events (`job:completed`), R2 keys, and Redis namespaces are defined in `AGENTS/CONTRACTS_AND_EVENTS.md`; job-result handling must be idempotent (terminal job states are immutable).
- **TypeScript:** `strict` always; no `any` (use `unknown` + narrow); no non-null `!`; `const` objects/union types instead of TS `enum`; explicit return types on public functions; `readonly` where possible.
- **Validation:** Zod schemas (shared) + class-validator DTOs at the NestJS boundary — validate before processing.
- **Every new endpoint:** Swagger decorators, `@UseGuards(JwtAuthGuard)` (+ `@Roles(...)` where needed), rate limiting where appropriate, **and an entry in `docs/API_REFERENCE.md`** (a test fails if a route is undocumented or a documented route no longer exists).
- **Standard response envelope** — success: `{ success: true, data, meta? }`; error: `{ success: false, error: { code, message, timestamp, path } }`. Use custom exception classes; the global exception filter shapes the output.

## Before You Commit (quality gates)

Full rules: `AGENTS/AGENT_GUIDELINES.md` §2.5 and §8, `AGENTS/CODE_STANDARDS.md` §2.4, §6.2 and §11. The ones that bite:

- **Root cause first.** No patches, shims or platform branches to make a dev shortcut work; no re-running or sleeping a flaky test. Environment problems are fixed in the environment.
- **Verify, then claim.** `pnpm lint && pnpm typecheck && pnpm test`; for `apps/mobile` also `pnpm --filter @serendeva/mobile bundle:check` and open the app in Expo Go. A green CI does not prove the app starts. Say what you did **not** run ("Not verified"); never imply a visual check you did not do.
- **Tests** wait for conditions (no sleeps), assert observable behaviour, and were seen failing without the change.
- **Code:** explicit return types (`ReactElement` for components), no `any`, no `!`, tokens not raw colours, `is/has/can/should` booleans, `handle*` handlers, `readonly` props.
- **CI:** the repositories are public, so Actions minutes are free; every pull request (drafts too) and every push to `main` and `develop` runs every job, whatever changed. Open a PR as a **draft** while iterating and mark it ready once local `lint`, `typecheck` and tests pass; a failing job is fixed by running its command locally, not by pushing a guess. Parallel jobs mean a PR waits for the slowest one (the API tests or the `docker` job).
- **Size:** PR ≤ 2000 changed lines (CI fails larger ones); stage explicit paths; Conventional Commits; update `PROGRESS.md` and the docs you changed.
- **Ask before** adding a dependency, and above all a native module (mobile must stay runnable in Expo Go).

## Conventions Quick Reference

Files `kebab-case.type.ts` · Classes/Interfaces `PascalCase` (no `I` prefix) · functions `camelCase` · constants/env `SCREAMING_SNAKE_CASE` · DTOs `PascalCase` + `Dto` · Zod schemas `camelCase` + `Schema` · API routes `kebab-case` under `/api/v1/`.

Conventional Commits enforced (commitlint via Husky). Branch names `<type>/SEV-<n>-<kebab-summary>` off `develop` (hotfixes off `main`); PRs ≤ 2000 changed lines (excluding lockfiles/generated files). Each app has its **own** `.env` — never share one across apps; never commit `.env` (keep `.env.example` current).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships. It is generated and **git-ignored** (machine-local): if `graphify-out/` is missing, build it with the graphify skill or `graphify update .`; never commit it.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
