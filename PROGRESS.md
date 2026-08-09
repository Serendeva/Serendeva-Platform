# Séréndeva Platform — Development Progress

> **Single source of truth for "where are we".** Update this file whenever you finish (or meaningfully advance) a unit of work. It is meant to be skimmed by humans and agents alike.
>
> **Rule for agents & contributors:** before starting work, read this file to find the next unchecked item; after finishing, tick the box, add a dated note in the Changelog, and bump _Last updated_. Keep checkboxes honest — only tick what is done **and verified**. See `AGENTS/AGENT_GUIDELINES.md` §2 and `CLAUDE.md`.

**Last updated:** 2026-08-06 · **Current phase:** Phase 0 **complete** ✅ → Phase 1 in progress · **Branch:** `develop`

> **Phase 0 verified:** `pnpm install && docker compose up -d && pnpm db:migrate && pnpm dev` yields a booting API (`/health` green, DB+Redis reachable), a building web portal (10 routes), and a bundling mobile app, with the full 23-table schema migrated + seeded. lint/typecheck/build/test all green.

**Legend:** `[ ]` todo · `[~]` in progress · `[x]` done & verified · `[-]` deferred / out of scope for now

---

## Phase 0 — Monorepo Scaffold (make the repo runnable)

Design spec: `docs/superpowers/specs/2026-07-12-scaffold-monorepo-design.md`

### 0.1 Docs & tracking

- [x] Adopt local self-hosted Postgres (dev + prod) — docs updated, merged to `main`
- [x] Scaffold spec written + `PROGRESS.md` created + guide docs updated (CLAUDE.md, AGENT_GUIDELINES.md)

### 0.2 Foundation & tooling (root)

- [x] `pnpm-workspace.yaml`, `turbo.json`, root `package.json` (scripts + `packageManager: pnpm@9`), root `tsconfig.json`
- [x] `.nvmrc`, `.npmrc` (hoisted for RN/Expo), `.gitignore`, root `.env.example`, `.prettierignore`, `CHANGELOG.md`, `LICENSE` (placeholder — choose license)
- [x] Husky (`pre-commit` → lint-staged) + `commit-msg` → commitlint; `commitlint.config.cjs`

### 0.3 Shared packages

- [x] `@serendeva/config` — ESLint flat (base/nest/react/next), Prettier, tsconfig bases
- [x] `@serendeva/types` — Zod schemas + `enums.ts` (const objects) + `contracts.ts` (cross-repo, `contractVersion`) + `api.ts` envelope
- [x] `@serendeva/database` — **full Prisma schema** from `DATABASE_SCHEMA.md` (32 models/enums), client export, `seed.ts` _(migration verified in 0.8)_
- [x] `@serendeva/utils`
- [x] `@serendeva/api-client` — fetch client + query key factory + hook skeleton
- [x] `@serendeva/ui` — placeholder (Tamagui deferred)

### 0.4 apps/api — NestJS (boots) _(files written; boot verified in 0.8)_

- [x] `main.ts` + `app.module.ts` + global setup (helmet, CORS, ValidationPipe, Swagger, pino, throttler)
- [x] `common/` — transform interceptor (`{success,data,meta}`, health bypassed), all-exceptions filter, zod pipe, decorators, guards, constants
- [x] `config/` typed config module (app/database/redis/storage/jwt)
- [x] `infrastructure/` — live PrismaService; storage/queue/cache thin services
- [x] `health` module — `/health`, `/health/ready` (Postgres `SELECT 1` + Redis `PING`)
- [x] Module stubs registered: auth, user, wardrobe, avatar, outfit, calendar, vendor, analytics, size, notification, admin
- [x] Vitest configured (unit response.util spec + health e2e)

### 0.5 apps/web — Next.js 15 (boots) — **placeholders only, UI not finalized** _(boot verified in 0.8)_

- [x] App Router folder structure: landing, `(auth)` login/register, `(dashboard)` overview/catalog/[id]/analytics/settings/api-keys — bare placeholder pages
- [x] Runtime plumbing only: TanStack Query provider wired to `@serendeva/api-client` (`lib/api.ts`); CSS Modules setup
- [-] Actual UI/screens — **deferred until designs are finalized**

### 0.6 apps/mobile — **Expo SDK 57 (prebuild) + React Navigation** — **placeholders only, UI not finalized**

> **Foundation reversed 2026-07-19/20:** the 2026-07-18 bare-RN-CLI restructure was reversed to **Expo prebuild** (Continuous Native Generation, New Architecture, Expo Modules API). Rationale: `docs/decisions/mobile-foundation-expo-prebuild-vs-bare-rn.md`. Migration checklist/status: `docs/decisions/mobile-expo-prebuild-migration-progress.md`. Docs (MOBILE_ARCHITECTURE / TECH_STACK / FOLDER_STRUCTURE) updated; `apps/mobile` config/deps swap + `expo prebuild` **verified** (typecheck + jest green).

- [x] Feature-sliced `src/features` (4 Simple + 3 Complex/Clean Arch), design-system, Core Platform, native bridges — scaffolded
- [x] Foundation swap bare RN CLI → Expo SDK 57 prebuild (package.json/app.config.ts/metro/babel/entry/eas.json, removed react-native.config.js+Gemfile+app.json, `native-modules/`→`modules/`) _(verified in 0.8)_
- [x] `expo prebuild` generates `ios/`+`android/` (gitignored, regenerable); `expo install --fix` version-aligned (reanimated 4.5.0, screens 4.25.2, safe-area-context 5.7.0) _(verified in 0.8)_
- [-] Actual UI/screens — **deferred until designs are finalized**
- [-] Native AR modules via Expo Modules API (Kotlin/Swift) — Stage 2

### 0.7 Docker / CI / hooks

- [x] `docker-compose.yml` (`postgres:17` + `redis:7`, named volumes) + `docker-compose.prod.yml` (starting point)
- [x] `docker/{api,web}.Dockerfile` + `nginx/nginx.conf` (starting points — image builds not verified this pass)
- [x] `.github/workflows/` (ci with postgres+redis services; deploy-api/web stubs) + CODEOWNERS + PR/issue templates
- [x] Husky hooks (done in 0.2)

### 0.8 Install & verify

- [x] `pnpm install` clean (1377 pkgs; pnpm 9.12.3 via user-local install — corepack couldn't symlink to /usr/bin)
- [x] `docker compose up -d postgres redis` (both healthy); `prisma generate` + `migrate` (init + hand-written CHECK/index) + `seed` (23 tables, XOR constraint, `lower(email)` unique index, 2 seed users)
- [x] API boots; `GET /health` → `{status:"ok"}`, `/health/ready` → db+redis true, 404 → error envelope, `/docs` Swagger up
- [x] Web builds (`next build`, all 10 routes prerendered)
- [x] Mobile: typecheck ✓ + Metro bundle ✓ (985 modules → iOS Hermes bundle; simulator not run in this env)
- [x] `pnpm lint` (12/12), `pnpm typecheck` (12/12), `pnpm build` (7/7), `pnpm test` (5/5: unit + e2e) green

**Phase 0 exit criteria:** `pnpm install && docker compose up -d && pnpm db:migrate && pnpm dev` yields a booting API (+ `/health`), a booting web portal, and a bundling mobile app, with the full schema migrated.

---

## Phase 1 — Core consumer backend (first real features)

> Not started. Ordered by dependency. Each becomes its own spec → plan → PR.

- [x] **Auth** — register/login, JWT access + rotating hashed refresh tokens (familyId reuse detection), guards (`SECURITY.md`, `API_DESIGN.md`) — core (PR2), Google Sign-In + reactivation-on-login, and email verification + password reset (PR3, `feature/SEV-3-auth-verification`) all e2e-verified (10 test files, 54/54 pass) against real Postgres+Redis; typecheck/lint/build all green.
- [ ] **User & body metrics** — profile CRUD, consumer-private body metrics (isolation enforced)
- [x] **Storage** — R2 upload pipeline (record-before-object, magic-byte + `sharp` re-encode, key-not-URL, signed URLs) — `StorageService.uploadSanitized`/`getSignedUrl`/`deleteObject`/`deletePrefix` live in `apps/api/src/infrastructure/storage/`, unit-verified (mocked S3 client, no live bucket). Consumed by `wardrobe` (wk5-6) and `avatar` (wk7-8) once those land.
- [x] **Wardrobe** — garment CRUD + `garment:process` enqueue + idempotent result handling (7 endpoints, `JobResultService` shared state machine, both result channels live, e2e-verified)
- [x] **Avatar** — `avatar:generate` enqueue + status, photo-based or `BodyMetrics`-based create/regenerate, `GET`/`DELETE /avatar`, idempotent result handling via the shared `JobResultService`. `POST /avatar/try-on` deferred (undefined contract surface — see `docs/superpowers/specs/2026-08-04-avatar-module-design.md`).
- [ ] **Outfit** — recommendation strategies + `outfit:recommend` enqueue
- [ ] **Calendar** — events + Google Calendar integration
- [ ] **Notifications** — WebSocket gateway + push
- [x] Cross-repo contract: publish JSON Schema for `serendeva-ai` (CI step)

## Phase 2 — B2B & mobile UX

- [ ] Vendor management + catalog
- [ ] Analytics (k=20 anonymization)
- [ ] Size mapping/recommendation
- [ ] Web dashboard real screens; mobile wardrobe/try-on/AR

---

## Changelog

- **2026-07-21** — **PR2/3 of Auth done:** `AuthController` (register/login/refresh/logout) wired into `AuthModule` with all Task 1-8 pieces (Argon2id `PasswordService`, rotating hashed-refresh `TokenService` with family reuse detection, HttpOnly refresh cookie + Origin-based CSRF guard for web, body-token fallback for mobile). 4 new e2e tests (`apps/api/test/auth.e2e-spec.ts`) pass against real Postgres+Redis; full suite 25/25, typecheck clean, lint 0 errors. Email verification + password reset still pending (PR3).
- **2026-07-12** — Switched dev/prod DB to self-hosted Postgres (merged to `main`). Started Phase 0 scaffold on `develop`: wrote design spec, created this tracker, updated guide docs.
- **2026-07-12** — **Phase 0 complete & verified.** Scaffolded foundation, 6 shared packages, NestJS API (boots to `/health`), Next.js web (placeholders), Expo mobile (placeholders), Docker/CI/hooks. Installed, migrated the full schema, and verified lint/typecheck/build/test + live health checks.
  - **Prisma 7 note:** the doc's classic `datasource { url }` is gone in Prisma 7 — connection URL now lives in `packages/database/prisma.config.ts`, and `PrismaClient` uses the **`@prisma/adapter-pg` driver adapter** (the "pure TS engine"). `DATABASE_SCHEMA.md` updated to match.
  - **Schema fix:** added the missing `CatalogItem ↔ CatalogEvent` back-relation (the doc's schema failed Prisma validation without it).
  - **Follow-ups (not blocking):** Dockerfile image builds not yet verified; choose a real LICENSE; enable GitHub branch protection + real CODEOWNERS; upgrade to newer framework majors (Next 16 / Expo 57) if desired.
- **2026-07-13** — Phase 0 merged to `main` (PR #1). Fixed CI: `prisma.config.ts` reads `DATABASE_URL` from `process.env` (CI has no `.env`). Bumped GitHub Actions to Node-24 runtimes (`actions/checkout@v5`, `actions/setup-node@v5`, `pnpm/action-setup@v5`) to clear the Node-20 deprecation warning.
- **2026-07-18** — **Mobile restructured** to match `AGENTS/MOBILE_ARCHITECTURE.md`: replaced Expo SDK 53 + Expo Router with React Native CLI 0.86 + React Navigation. Feature-sliced architecture with 7 features (4 Simple flat modules + 3 Complex with Clean Architecture presentation/domain/data), Design System, Core Platform (infrastructure/capabilities/navigation/API client), Native Bridges (port/adapter), and full iOS/Android native module stubs (BodyScan, Camera, Glass, Haptics, Payments). 203 files scaffolded across `src/` (TS/TSX), `ios/NativeModules/` (Swift + Obj-C), and `android/nativemodules/` (Kotlin).
- **2026-07-19** — **Mobile foundation reversed: bare RN CLI → Expo prebuild.** Decision after comparison (`docs/decisions/mobile-foundation-expo-prebuild-vs-bare-rn.md`): Expo prebuild (Continuous Native Generation) + New Architecture + Expo Modules API keeps full native power (ARKit/ARCore) *and* EAS/OTA/config-plugins with a one-command exit to bare; bare buys zero runtime perf, costs permanent native-dir upkeep. Verified Expo SDK 57 pins RN 0.86.0 / React 19.2.3 (no downgrade). Feature-sliced `src/features` + React Navigation + `src/design-system` + jest kept. Docs updated: `MOBILE_ARCHITECTURE.md` (v2.0), `TECH_STACK.md`, `FOLDER_STRUCTURE.md`. Also fixed the legacy `NativeModules` async-bridge (the real 60 FPS bug) → Expo Modules API in §9.4/§11. `apps/mobile` config/deps swap + `expo prebuild` verification tracked in `docs/decisions/mobile-expo-prebuild-migration-progress.md`.
- **2026-07-20** — **Expo prebuild migration verified end-to-end.** `pnpm install` → `expo install --fix` (aligned reanimated 4.5.0, screens 4.25.2, safe-area-context 5.7.0) → `expo prebuild` (generates `ios/`+`android/`, bundle ID `com.serendeva.mobile.dev` correct) → `pnpm typecheck --filter=@serendeva/mobile` (clean) → `pnpm test --filter=@serendeva/mobile` (1/1 pass). Two real fixes found and applied: (1) SDK 57 removed `newArchEnabled` from `ExpoConfig`'s type — New Architecture is default-on now, confirmed via generated `android/gradle.properties`; removed the stale field from `app.config.ts` and `MOBILE_ARCHITECTURE.md`. (2) `react-native-gesture-handler` needs its own jest setup (`setupFiles: ['react-native-gesture-handler/jestSetup']`) — standard library requirement, unrelated to Expo. Simulator run still not possible in this environment. Full checklist closed in `docs/decisions/mobile-expo-prebuild-migration-progress.md`.
- **2026-07-21:** Auth — Google Sign-In (`POST /auth/google`) added: OAuthAccount identity-link model, auto-link on verified email, nullable User.passwordHash. Auto-link to an unverified existing account nulls its passwordHash + revokes sessions (account pre-hijacking mitigation, SECURITY.md §2.3). Verification/reset flows (PR3 of the original auth-module plan) still pending. **Fixed 2026-07-22:** reactivation-on-login is now implemented for both password login and Google sign-in — see the 2026-07-22 entry below.
- **2026-07-22:** Auth — Deletion-pending accounts (`isActive: false`, `deletionRequestedAt` set, 30-day grace period per DATA_LIFECYCLE.md §4) are now reactivated on successful re-authentication, closing the gap flagged in the 2026-07-21 entry above. `AuthService.login` clears `isActive`/`deletionRequestedAt` in the same `user.update` write as `lastLoginAt` and builds the response from the post-update row. `GoogleAuthService.linkExistingUser` does the same for the existing-user auto-link path, using the freshest row (post-verification-mitigation `user`, not the original `existingUser` snapshot) so a deletion-pending-and-unverified account gets both fixes applied correctly. `register` and Google's new-user creation path are untouched (new rows always start `isActive: true`).
- **2026-07-29:** Auth — PR3 closed: `POST /auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password` all live. `VerificationService` issues Redis-backed, sha256-hashed, single-use tokens (24h verify / 30min reset, `SECURITY.md` §2.4) and sends them via the `EMAIL_SERVICE` DI port (`LoggerEmailService` in dev) rather than returning the raw link over HTTP. `AuthService.register` now triggers the first verification email; `forgot-password` always answers 200 (no account-existence oracle); `reset-password` revokes all refresh-token families on success. 5 new e2e tests (`apps/api/test/auth-verification.e2e-spec.ts`) pass against real Postgres+Redis; full suite 10 files/54 tests green, typecheck clean, lint 0 errors, build clean.
- **2026-07-30:** Storage — R2 upload pipeline infra done: `StorageService.uploadSanitized` (magic-byte sniff via `file-type`, `sharp` re-encode stripping EXIF/GPS + orientation-normalize, decompression-bomb guard via `limitInputPixels`, animated-image rejection), `getSignedUrl` (1h default TTL), `deleteObject`/`deletePrefix` (paginated, batches of <=1000 per S3 API caps) all live in `apps/api/src/infrastructure/storage/`. `S3Client` is injected via a new `S3_CLIENT` DI token (factory fails loud at boot on missing `R2_*` env vars, matching the existing `DATABASE_URL` fail-fast precedent) so tests fake the client instead of mocking the AWS SDK. No HTTP endpoints of its own and no DB writes — pure infra consumed by upload-taking modules (`wardrobe` wk5-6 next, `avatar` wk7-8 after). 17 new unit tests (`image-sanitizer.spec.ts`, `storage.service.spec.ts`), no live R2 bucket touched. Full suite verification: 71 tests/12 files pass, typecheck clean, lint clean, build clean.
- **2026-08-02:** **Wardrobe Module complete.** `WardrobeModule` ships 7 endpoints (`GET /wardrobe/garments` list, `POST /wardrobe/garments` upload, `GET /wardrobe/garments/:id` get, `PATCH /wardrobe/garments/:id` update, `DELETE /wardrobe/garments/:id` delete, `GET /wardrobe/garments/:id/3d` 3d assets, `GET /wardrobe/stats` stats), `JobResultService` (shared idempotent result state machine, reusable infrastructure for `avatar:generate` and `outfit:recommend` tasks later), `GarmentResultHandler` (executes on result, applies the 0.6 confidence threshold), and both result-delivery channels (`QueueEventsListener` via BullMQ job completion events + signed HTTP callback route). E2E verified: `wardrobe.e2e-spec.ts` tests both channels including a real worker round-trip with real Postgres+Redis+BullMQ (using an in-process BullMQ `Worker` stub that returns canned results). Full suite: **107 tests / 19 test files pass**, typecheck clean, lint clean, build clean. No live `serendeva-ai` repo touched (cross-repo contract test scope deferred, not missing).
- **2026-08-02 (fix wave):** Pre-merge branch review on `feature/SEV-5-wardrobe-module` found 3 Critical + 5 Important issues, all fixed in one pass: `INTERNAL_SERVICE_SECRET` now fails loud at guard construction instead of defaulting to an empty-string HMAC key (`app.config.ts`, `internal-callback.guard.ts`); `QueueEventsListener`'s BullMQ event handlers now `.catch()` their async work and both `Queue`/`QueueEvents` have `'error'` listeners, so a malformed worker result or a Redis blip logs instead of crashing the process; the QueueEvents completion path now cross-checks the BullMQ event's `jobId` against the envelope's own `jobId` before applying a result (mirrors the existing HTTP callback check); `GET /wardrobe/stats` now maps `mostWorn` through `GarmentResponseDto.from` instead of leaking raw R2 keys; `isFavorite` filtering (`garmentFilterSchema`) and the create schema both use an explicit `booleanish` Zod helper instead of `z.coerce.boolean()`, which was silently treating `isFavorite=false` as `true`; `POST /wardrobe/garments` now 400s cleanly when the `image` field is missing instead of a raw 500 after already creating (and burning a quota slot for) the Garment row. This changelog entry's own endpoint list above was also corrected (was previously mis-enumerated). Full verification suite re-run: see report at `.superpowers/sdd/2026-07-31-wardrobe-module/final-fix-report.md`.
- **2026-08-04:** **Cross-repo contract JSON Schema pipeline done.** Filled 3 schemas `contracts.ts` was missing vs `CONTRACTS_AND_EVENTS.md` (`garment:generate-3d` data+result, `body:measure` result, `avatar:generate` result). Added `packages/types/scripts/generate-contract-schema.ts` (`buildContractSchemaDocument()`, `zod-to-json-schema`) producing `packages/types/schema/contracts.schema.json`, committed and drift-checked in `ci.yml`'s new `contract-check` step (`git diff --exit-code` after regenerating). `publish-contracts.yml` uploads the artifact to the GitHub Release on `v*` tags for `serendeva-ai` to consume via `gh release download`. 9 new tests (5 schema-parse + 4 generator/meta-schema), typecheck/lint/build green; test suite green except one pre-existing, environment-caused e2e failure unrelated to this branch (auth.e2e-spec.ts's Google ID token test — no outbound HTTPS to googleapis.com in this sandbox; confirmed via git diff --stat develop...HEAD touching zero apps/api/ files). No `serendeva-ai`-side changes (out of scope, separate repo).
- **2026-08-05:** **Avatar Module complete.** `AvatarModule` ships create-or-regenerate (`POST /avatar`, photo-based via `FileFieldsInterceptor` or existing-`BodyMetrics`-based), `GET /avatar` (status + signed mesh/thumbnail URLs), `DELETE /avatar` (R2-prefix-then-row ordering), and `AvatarResultHandler` (registers with the existing shared `JobResultService` state machine, no new shared infra). `QueueEventsListener` now subscribes to the `avatar` queue alongside `garment`. Decoupled from Umaya's not-yet-built `user`/`BodyMetrics` module by reading the `BodyMetrics` table directly — same no-cross-module-call pattern `wardrobe` uses for its own tables; the metrics-based path activates automatically once her endpoint ships. `POST /avatar/try-on` deferred — its job type/schema/cache table don't exist anywhere in the registry yet (new contract surface, cross-repo with Chamath's worker), tracked as a follow-up. New additive error code `AVATAR_NOT_FOUND` (404). Full verification: lint/typecheck/build/test all green (see commit history on `feature/SEV-8-avatar-module`).
- **2026-08-05 (final review fix wave):** Pre-merge whole-branch review on `feature/SEV-8-avatar-module` found 2 Critical + 4 Important issues, all fixed: a `sidePhoto`-only request (no `frontPhoto`) is now rejected with `400` instead of building an ambiguous, positionally-meaningless `bodyPhotoKeys` array a worker could silently misread; `AvatarResultHandler.onCompleted`/`onFailed` now use `tx.avatar.updateMany` instead of `tx.avatar.update`, so a result landing for an avatar deleted mid-flight (`DELETE /avatar` doesn't cancel an in-flight job) no-ops instead of throwing Prisma P2025 and rolling back the whole `$transaction` — which previously left the `ProcessingJob` permanently stuck off `COMPLETED`/`FAILED`; the read-then-`upsert` concurrency guard (a TOCTOU race letting two concurrent `POST /avatar` both enqueue) is replaced by `AvatarService.claimGenerating`, an atomic `updateMany`-then-`create` claim mirroring `job-result.service.ts`'s existing race-guard idiom, with a `P2002`-on-create fallback for the narrower concurrent-first-creation race; e2e tests now assert `error.code` (`AVATAR_NOT_FOUND`/`AVATAR_NOT_READY`), not just bare HTTP status; the R2-prefix-before-row delete test now asserts actual call order, not just that both mocks fired; and the metrics-based e2e test now asserts the enqueued `ProcessingJob.payload.measurements` matches the real mapped shape, not just a `202`. Full verification: 18 avatar unit tests + 7 avatar e2e tests pass, full `apps/api` suite 149 tests/24 files green, typecheck clean, lint clean. Report: `.superpowers/sdd/2026-08-05-avatar-module/final-review-fix-report.md`.
- **2026-08-06:** **Avatar module merged to `develop`** (PR #15, CI green). Follow-up pass closed 4 remaining Minor findings first: `createOrRegenerate`'s catch block now uses `avatar.updateMany` instead of `avatar.update` to mark `FAILED`, closing the same P2025-on-deleted-row class the final-review fix wave already closed in `AvatarResultHandler`; `claimGenerating`'s winning-claim re-fetch uses `findUnique` + `AvatarNotFoundException` instead of `findUniqueOrThrow`, turning a possible uncaught 500 into a clean 404; the `P2002` create-race catch now checks `err.meta.target` includes `userId` before treating it as a generation race, guarding against future schema drift; `POST /avatar` gained `@ApiConsumes('multipart/form-data')` for correct Swagger rendering. 16/16 avatar unit tests, 152/152 full `apps/api` suite, typecheck/lint clean. Deliberately left open (tracked separately, not blocking): `QueueService.enqueue`'s missing job-envelope `traceId` (shared with `wardrobe`, needs a signature change touching both modules), the `traceId`-extraction duplication between `avatar.controller.ts`/`wardrobe.controller.ts`, and a self-healing spurious-409 interleaving in `claimGenerating`. `POST /avatar/try-on` still deferred pending its own contract spec.
- **2026-08-06 (`fix/SEV-9-job-envelope-and-race-hardening`):** Closed the `QueueService.enqueue` job-envelope gap flagged above. `enqueue` now takes `traceId`/`userId` and wraps every payload in the `JobEnvelope` (`contractVersion`, `jobId`, `traceId`, `userId`, `enqueuedAt`, `data`) already declared in `contracts.ts` — both callers (`AvatarService.createOrRegenerate`, `WardrobeService.createGarment`) updated; no `CONTRACT_VERSION` bump, since the envelope shape was already declared on `develop` (callback-side validation already checks `envelope.jobId`) and only the producer was non-conformant. **Cross-repo note for `serendeva-ai`:** `job.data` on every queue is now the envelope, not the bare payload — the worker must read `envelope.data`. Also closed `GarmentResultHandler`'s `update`→`updateMany` P2025-on-deleted-row race (mirrors the same fix already shipped in `AvatarResultHandler`), including the FK-guard (`count > 0`) before the `garmentMetadata` upsert. 55/55 wardrobe+avatar+queue unit tests, 153/153 full `apps/api` suite (incl. e2e round-trip through real BullMQ with the new envelope), typecheck/lint clean.
