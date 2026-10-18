# User Module (Profile, Body Metrics, Body-Data Consent) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the empty `UserModule` with `GET/PATCH /users/me`, consumer-private body-metrics CRUD, and a body-data consent gate — unblocking mobile Profile, size, deletion and the avatar metrics path.

**Architecture:** Same shape as `calendar`/`wardrobe`: thin controllers → services using `PrismaService` directly (no repository layer in this codebase), Zod schemas in `@serendeva/types` wrapped by `createZodDto`, domain exceptions with `code`. Consent is one nullable column (`User.bodyDataConsentAt`) enforced by a reusable `BodyDataConsentGuard` that the later photo-detect and avatar-photo paths also use.

**Tech Stack:** NestJS, Prisma 7 (`@prisma/adapter-pg`), Zod + `nestjs-zod`, Vitest, real Postgres + Redis for e2e.

**Spec:** `AGENTS/API_DESIGN.md` §3 (lines 144-224), `AGENTS/SECURITY.md` §3.2/§4.2, `AGENTS/DATA_LIFECYCLE.md` §1/§4, `docs/superpowers/plans/2026-10-18-production-readiness-plan.md` (G1, G7). The spec has **gaps**, resolved in "Design decisions" below.

Branch: `feature/SEV-<n>-user-module` off `develop` (use your issue number).

## Design decisions (my calls — the spec is silent; Dimath to veto)

1. **Consent storage:** new nullable column `User.bodyDataConsentAt DateTime?` (null = no consent). No separate table: consent is a single boolean-with-timestamp for one purpose. API_DESIGN only names `CONSENT_REQUIRED` (403) and defers to SECURITY.md §7, which has no design.
2. **Consent endpoint:** `PUT /users/me/consents/body-data` body `{granted: boolean}` → 200 `{bodyDataConsent: boolean, grantedAt: string | null}`. Idempotent. Revoking sets the column to null; it does **not** delete existing metrics (user deletes them via `DELETE /users/me/body-metrics`), but it blocks further writes.
3. **Consent applies to writes only.** `PUT /users/me/body-metrics` requires consent (`CONSENT_REQUIRED`). `GET`/`DELETE` of your own data never require consent.
4. **`PUT /users/me/body-metrics` semantics:** upsert; omitted fields unchanged, explicit `null` clears a field; every manual write sets `source: "manual"` and `confidence: null`. Body must contain at least one field.
5. **Bounds (cm unless noted):** height 50–260, weight 2–400 (kg), chest/waist/hips 20–250, shoulderWidth 10–100, armLength 20–120, inseam 20–130, neckCirc 15–80, footLength 10–40, footWidth 4–20.
6. **Out of this plan** (separate plans): `POST /users/me/body-metrics/detect` (needs `body:measure` flow, W2+), `DELETE /users/me` + `user:purge` (Umaya W2 / Dimath W3), `GET /users/me/data-export`, the W1 contract PR for `outfit`/`notification`/`vendor` stubs (needs its own read of API_DESIGN for those modules — do as a sibling plan with Malan), Idempotency-Key (global, W2).
7. **Rate limits:** mutating routes `@Throttle({ default: { limit: 20, ttl: 60_000 } })`; reads use the global default.
8. **New additive error codes:** `USER_NOT_FOUND` (404), `CONSENT_REQUIRED` (403), `BODY_METRICS_NOT_FOUND` (404).

## Global Constraints

- TypeScript `strict`; no `any`; no non-null `!`; const objects not `enum`; explicit return types on public functions; `readonly` where possible.
- Layering: controller (HTTP only) → service → `PrismaService`; no Prisma in controllers; Prisma only, `select` only needed fields.
- Every endpoint: Swagger decorators, `@UseGuards(JwtAuthGuard)`, throttling where mutating.
- Response envelope is added by the global interceptor — controllers return the bare `data`.
- Body metrics are consumer-private: never in `publicUserSchema`, never returned by any non-self route, **never logged** (redaction paths + test).
- Do not rename `BodyMetrics` columns (`avatar.service.ts:39,215-229` reads them directly).
- Names: files `kebab-case.type.ts`; DTO classes `PascalCase` + `Dto`; Zod schemas `camelCase` + `Schema`.
- Conventional Commits; PRs ≤ 400 changed lines (split into the PR boundaries noted below if exceeded: PR-A = Tasks 1-3, PR-B = Tasks 4-8).

## Review Focus

- `PATCH /users/me` with `{}` or unknown keys (`role`, `email`, `isVerified`): must not change those fields (expect 200, unchanged, or 400 on empty — pinned in Task 4).
- `PUT body-metrics` with zero fields, negative numbers, `NaN`/string numbers, `source: "scan"`: 400 `VALIDATION_ERROR`, nothing persisted (Task 1, Task 6).
- User revokes consent then PUTs: 403 `CONSENT_REQUIRED`; existing metrics still readable and deletable (Task 5, Task 7).
- A deactivated user (`isActive: false`) token still valid for up to 15 min: `GET /users/me` must still not leak another user's data; cross-user isolation (user B cannot read/overwrite A's metrics — route is `/me` only) (Task 7).
- Body-metric field values must not appear in HTTP log lines of a PUT request (Task 3).

---

### Task 1: Shared types — body metrics, consent, profile response

**Files:**
- Create: `packages/types/src/body-metrics.ts`
- Modify: `packages/types/src/enums.ts` (add `BODY_METRICS_SOURCE`), `packages/types/src/user.ts` (add `UserProfileResponse`), `packages/types/src/index.ts` (add `export * from './body-metrics'`)
- Test: `packages/types/src/__tests__/body-metrics.spec.ts`

**Interfaces:**
- Produces:
  - `BODY_METRICS_SOURCE = { MANUAL: 'manual', PHOTO: 'photo', SCAN: 'scan' } as const` and `type BodyMetricsSource`
  - `upsertBodyMetricsSchema` (Zod) / `UpsertBodyMetricsInput` — optional+nullable numeric fields `height, weight, chest, waist, hips, shoulderWidth, armLength, inseam, neckCirc, footLength, footWidth` with the bounds from Design decision 5; `.strict()`; refine "at least one key present"; no `source` key accepted
  - `setBodyDataConsentSchema = z.object({ granted: z.boolean() }).strict()` / `SetBodyDataConsentInput`
  - `interface BodyMetricsResponse` (`readonly id`, the 11 numeric fields as `number | null`, `source: BodyMetricsSource`, `confidence: number | null`, `updatedAt: string`)
  - `interface BodyDataConsentResponse { readonly bodyDataConsent: boolean; readonly grantedAt: string | null }`
  - in `user.ts`: `interface UserProfileResponse { readonly id; email; firstName; lastName; role: Role; isVerified: boolean; skinTone: string | null; bodyDataConsent: boolean; createdAt: string }` — no body-metric fields

- [ ] **Step 1: Write failing tests** in `body-metrics.spec.ts`: `accepts {height: 175.5}`; `rejects {}` (at least one field); `rejects {height: 10}` and `{height: 300}` (bounds); `rejects {height: '175'}` (no coercion); `accepts {waist: null}` (clear); `rejects {source: 'scan'}` and unknown keys (`.strict()`); `setBodyDataConsentSchema rejects {granted: 'yes'}`; `BODY_METRICS_SOURCE` values are `'manual' | 'photo' | 'scan'`.
- [ ] **Step 2:** Run `pnpm test --filter=@serendeva/types` — expect FAIL (module missing).
- [ ] **Step 3:** Implement the file/exports above (use the existing `enums.ts` const-object style; derive input types with `z.infer`).
- [ ] **Step 4:** Run `pnpm test --filter=@serendeva/types && pnpm typecheck --filter=@serendeva/types && pnpm lint --filter=@serendeva/types` — expect PASS. Also confirm `pnpm --filter=@serendeva/types` contract-schema regeneration produces **no diff** (`git diff --exit-code packages/types/schema`).
- [ ] **Step 5:** Commit `feat(types): add body-metrics, consent and profile response schemas`.

### Task 2: Prisma — consent column + migration

**Files:**
- Modify: `packages/database/prisma/schema.prisma` (`model User`, near line 104-135: add `bodyDataConsentAt DateTime?`)
- Create: migration via `pnpm --filter=@serendeva/database exec prisma migrate dev --name add_body_data_consent`

**Interfaces:**
- Produces: `User.bodyDataConsentAt: Date | null` in the generated client.

- [ ] **Step 1:** Add the column; run the migrate command above against the local docker Postgres (`docker compose up -d` first).
- [ ] **Step 2:** Verify: `pnpm db:generate && pnpm typecheck --filter=@serendeva/api` PASS; open the generated `migration.sql` and confirm it is only `ALTER TABLE "users" ADD COLUMN "bodyDataConsentAt" TIMESTAMP(3);` (no accidental drift).
- [ ] **Step 3:** Update `AGENTS/DATABASE_SCHEMA.md` User model with the new column (one line).
- [ ] **Step 4:** Commit `feat(database): add user bodyDataConsentAt column`.

### Task 3: Never-log — redact body-metric fields

**Files:**
- Modify: `apps/api/src/config/http-logger.config.ts` (`getHttpLogRedactPaths()`)
- Test: `apps/api/src/config/__tests__/http-logger.config.spec.ts`

**Interfaces:**
- Consumes: existing `getHttpLogRedactPaths(): string[]`.
- Produces: the returned list also contains `req.body.<field>` for each of the 11 body-metric field names and `res.body.<field>`-style coverage is **not** needed (response bodies are not logged — assert that in the test by checking the existing config does not log `res.body`).

- [ ] **Step 1:** Add failing test: for every field in `['height','weight','chest','waist','hips','shoulderWidth','armLength','inseam','neckCirc','footLength','footWidth']`, `getHttpLogRedactPaths()` contains `req.body.<field>`. Add a second test that runs the real pino instance config (as the existing spec does) over `{req: {body: {height: 175, waist: 80}}}` and asserts neither value appears in the serialized line.
- [ ] **Step 2:** Run `pnpm test --filter=@serendeva/api -- http-logger` — FAIL.
- [ ] **Step 3:** Extend `getHttpLogRedactPaths()` with the 11 paths.
- [ ] **Step 4:** Run the same test — PASS.
- [ ] **Step 5:** Commit `feat(api): redact body-metric fields from http logs`.

*(PR-A boundary: Tasks 1-3.)*

### Task 4: Exceptions + `UserService` (profile, consent)

**Files:**
- Create: `apps/api/src/modules/user/exceptions/user.exceptions.ts`, `apps/api/src/modules/user/user.service.ts`
- Test: `apps/api/src/modules/user/__tests__/user.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (`../../infrastructure/database/prisma.service`), `HasErrorCode` (`common/exceptions/has-error-code.interface`), `UpdateProfileInput`, `UserProfileResponse`, `BodyDataConsentResponse`.
- Produces (exceptions, each `implements HasErrorCode` with `readonly code`):
  - `UserNotFoundException extends NotFoundException` — `USER_NOT_FOUND`
  - `ConsentRequiredException extends ForbiddenException` — `CONSENT_REQUIRED`
  - `BodyMetricsNotFoundException extends NotFoundException` — `BODY_METRICS_NOT_FOUND`
- Produces (`UserService`):
  - `getProfile(userId: string): Promise<UserProfileResponse>`
  - `updateProfile(userId: string, input: UpdateProfileInput): Promise<UserProfileResponse>`
  - `setBodyDataConsent(userId: string, granted: boolean): Promise<BodyDataConsentResponse>`

- [ ] **Step 1: Write failing tests** with the in-memory Prisma fake style from `calendar.service.spec.ts` (`makeDeps()` Map-backed `user.findUnique/update`): `getProfile returns profile with bodyDataConsent=false when column null`; `getProfile maps bodyDataConsentAt to true`; `getProfile throws UserNotFoundException for unknown id`; `updateProfile updates only firstName/lastName/skinTone` (assert `update` called with exactly the provided keys; `skinTone: null` clears it); `updateProfile with empty input returns the unchanged profile without calling update`; `setBodyDataConsent(true) sets bodyDataConsentAt to a Date and returns grantedAt ISO`; `setBodyDataConsent(true) twice keeps the first grantedAt` (idempotent — does not bump timestamp); `setBodyDataConsent(false) sets null and returns {bodyDataConsent:false, grantedAt:null}`; `P2025 on update maps to UserNotFoundException`.
- [ ] **Step 2:** Run `pnpm test --filter=@serendeva/api -- user.service` — FAIL.
- [ ] **Step 3:** Implement exceptions and `UserService`. Always `select` only `id,email,firstName,lastName,role,isVerified,skinTone,bodyDataConsentAt,createdAt`; map to `UserProfileResponse` (ISO strings). Use the `isRecordNotFound` P2025 helper pattern from `calendar.service.ts`.
- [ ] **Step 4:** Run tests — PASS.
- [ ] **Step 5:** Commit `feat(user): add UserService profile and consent`.

### Task 5: `BodyMetricsService` + `BodyDataConsentGuard`

**Files:**
- Create: `apps/api/src/modules/user/body-metrics.service.ts`, `apps/api/src/modules/user/guards/body-data-consent.guard.ts`
- Test: `apps/api/src/modules/user/__tests__/body-metrics.service.spec.ts`, `apps/api/src/modules/user/__tests__/body-data-consent.guard.spec.ts`

**Interfaces:**
- Consumes: `PrismaService`, exceptions from Task 4, `UpsertBodyMetricsInput`, `BodyMetricsResponse`, `AuthUser` (`common/decorators/current-user.decorator`).
- Produces:
  - `BodyMetricsService.upsert(userId: string, input: UpsertBodyMetricsInput): Promise<BodyMetricsResponse>` — `prisma.bodyMetrics.upsert` keyed by `userId`; `create` and `update` both set `source: 'manual'`, `confidence: null` plus provided fields; `null` clears
  - `BodyMetricsService.get(userId: string): Promise<BodyMetricsResponse>` — throws `BodyMetricsNotFoundException` if no row
  - `BodyMetricsService.remove(userId: string): Promise<void>` — `deleteMany({where:{userId}})` (idempotent, no error if absent)
  - `BodyDataConsentGuard implements CanActivate` — reads `request.user.id`, `select: { bodyDataConsentAt }`; throws `ConsentRequiredException` when null; throws `UserNotFoundException` when user row missing. Exported from `UserModule` for reuse by avatar/photo paths.

- [ ] **Step 1: Write failing tests:** service — `upsert creates a row with source manual and confidence null`; `upsert merges: second call with {waist} leaves height unchanged`; `upsert with waist:null clears waist`; `get throws BodyMetricsNotFoundException when absent`; `remove is idempotent`; `every query is scoped by the userId argument` (assert `where.userId`). Guard — `allows when bodyDataConsentAt set`; `throws CONSENT_REQUIRED when null`; `throws USER_NOT_FOUND when row missing`.
- [ ] **Step 2:** Run the two spec files — FAIL.
- [ ] **Step 3:** Implement both. `select` only needed columns; response maps `updatedAt` to ISO.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat(user): add BodyMetricsService and BodyDataConsentGuard`.

### Task 6: Controllers, DTOs, module wiring

**Files:**
- Create: `apps/api/src/modules/user/user.controller.ts`, `apps/api/src/modules/user/body-metrics.controller.ts`, `apps/api/src/modules/user/dto/update-profile.dto.ts`, `dto/upsert-body-metrics.dto.ts`, `dto/set-body-data-consent.dto.ts`
- Modify: `apps/api/src/modules/user/user.module.ts` (providers: `UserService`, `BodyMetricsService`, `BodyDataConsentGuard`; controllers; `exports: [UserService, BodyDataConsentGuard]`)
- Test: `apps/api/src/modules/user/__tests__/user.http.spec.ts` (mirrors `calendar.http.spec.ts`: controller with mocked services, validation pipe on)

**Interfaces:**
- Consumes: Tasks 1, 4, 5; `JwtAuthGuard`, `CurrentUser`/`AuthUser`.
- Produces routes (all `@UseGuards(JwtAuthGuard)`, `@ApiTags('users')`, `@ApiBearerAuth()`):
  - `GET /users/me` → `UserProfileResponse`
  - `PATCH /users/me` (body `UpdateProfileDto`) → `UserProfileResponse`; `@Throttle` 20/min
  - `PUT /users/me/consents/body-data` (body `SetBodyDataConsentDto`) → `BodyDataConsentResponse`, 200; `@Throttle` 20/min
  - `PUT /users/me/body-metrics` (body `UpsertBodyMetricsDto`) → `BodyMetricsResponse`, 200; `@UseGuards(JwtAuthGuard, BodyDataConsentGuard)`; `@Throttle` 20/min
  - `GET /users/me/body-metrics` → `BodyMetricsResponse`
  - `DELETE /users/me/body-metrics` → 204 (`@HttpCode(HttpStatus.NO_CONTENT)`)
  - DTOs are one-liners: `class UpsertBodyMetricsDto extends createZodDto(upsertBodyMetricsSchema) {}` etc.

- [ ] **Step 1: Write failing HTTP tests:** `PUT /users/me/body-metrics {}` → 400; `{height: -1}` → 400; `{source: 'scan'}` → 400; `PATCH /users/me {role: 'ADMIN'}` ignored/400 and `UserService.updateProfile` never receives `role`; `GET /users/me` response has no key named like any body-metric field; `DELETE` returns 204 with empty body.
- [ ] **Step 2:** Run `pnpm test --filter=@serendeva/api -- user.http` — FAIL.
- [ ] **Step 3:** Implement controllers (HTTP only; delegate to services) and wire the module. Route order matters: declare `me/body-metrics` and `me/consents/body-data` routes in their own controller (`@Controller('users/me')`) so they do not collide with `GET /users/me`.
- [ ] **Step 4:** Run tests, then `pnpm typecheck --filter=@serendeva/api && pnpm lint --filter=@serendeva/api` — PASS. Also hit `/docs` once to confirm Swagger renders the six routes.
- [ ] **Step 5:** Commit `feat(user): add profile, consent and body-metrics endpoints`.

### Task 7: E2E + isolation

**Files:**
- Create: `apps/api/test/user.e2e-spec.ts` (copy the bootstrap/`registerAndLogin`/cleanup pattern from `avatar.e2e-spec.ts`; emails `@e2e-user.test`)

**Interfaces:**
- Consumes: full app, real Postgres + Redis.

- [ ] **Step 1: Write the e2e cases** (all must fail before Task 6 wiring is complete, pass after): register → `GET /users/me` returns profile with `bodyDataConsent:false`; `PATCH` changes names and `skinTone`; `PUT body-metrics` without consent → 403 `error.code === 'CONSENT_REQUIRED'`; grant consent → `PUT {height:175, waist:80}` 200 → `GET` returns them with `source:'manual'`; second `PUT {waist:null}` clears waist, height stays; revoke consent → `PUT` 403 again, `GET` still 200, `DELETE` 204 then `GET` 404 `BODY_METRICS_NOT_FOUND`; **isolation:** user B `GET /users/me/body-metrics` is 404 (never user A's) and `GET /users/me` for A contains no body-metric keys; unauthenticated calls → 401.
- [ ] **Step 2:** Run `pnpm test --filter=@serendeva/api -- user.e2e` against `docker compose up -d` — confirm PASS.
- [ ] **Step 3:** Add one avatar-compat assertion: after `PUT body-metrics`, `prisma.bodyMetrics.findUnique({where:{userId}})` returns a row whose `height/waist` columns match (guards the direct-read contract used by `avatar.service.ts:39`).
- [ ] **Step 4:** Run full `pnpm test --filter=@serendeva/api` (expect prior 153+ tests still pass; the known sandbox-only Google-token e2e failure may appear), `pnpm typecheck`, `pnpm lint`, `pnpm build`.
- [ ] **Step 5:** Commit `test(user): add e2e coverage for profile, consent and body metrics`.

### Task 8: Docs and tracker

**Files:**
- Modify: `AGENTS/API_DESIGN.md` (§3: document `GET /users/me` response shape, `PATCH` body, `PUT /users/me/consents/body-data`, `DELETE /users/me/body-metrics`; error table: add `BODY_METRICS_NOT_FOUND`; clarify `CONSENT_REQUIRED` points to the new endpoint), `AGENTS/SECURITY.md` §7 (one line: consent = `bodyDataConsentAt`, revoke blocks writes), `PROGRESS.md` (tick **User & body metrics** in Phase 1 with scope note "detect/deletion/export pending"; tick the `user` core box in §2.1; add dated Changelog line), `apps/mobile` untouched.

- [ ] **Step 1:** Make the doc edits; run `graphify update .` (AST-only).
- [ ] **Step 2:** Commit `docs: document user module endpoints and consent`; open PR to `develop` (split PR-A / PR-B if over 400 lines), mention in the PR description the 8 design decisions for Umaya/Malan review.

## Self-review notes

- Spec coverage: GET/PATCH `/users/me`, PUT/GET body-metrics, consent gate, never-log, isolation → Tasks 1-7. Not covered by design: detect, `DELETE /users/me`, data-export, contract stubs, Idempotency-Key (Design decision 6).
- Type consistency: `UserProfileResponse`, `BodyMetricsResponse`, `BodyDataConsentResponse`, `UpsertBodyMetricsInput`, service method names, exception names and guard name are used identically across Tasks 1, 4, 5, 6.
- Mobile impact: `GET /users/me` now returns a 200 profile (`id,email,firstName,lastName,role,isVerified,skinTone,bodyDataConsent,createdAt`) — Malan can wire `useProfile` against it immediately.
