# Outfit Endpoints (manual outfits) Implementation Plan

> **For agentic workers:** execute task-by-task with TDD (RED → GREEN → commit). Steps use checkbox syntax.

**Goal:** Let a user build, list, read and delete their own manual outfits from wardrobe garments, so mobile gets an `outfitId` for `POST /avatar/try-on`. Recommendations (`/outfits/suggestions/*`, `save`, `wear`) are out of scope.

**Architecture:** `OutfitService` (owner-scoped Prisma access, nested atomic create) + `OutfitViewService` (response shaping with signed garment URLs) behind a thin `OutfitController` in the existing `OutfitModule`. Same shape as `calendar`/`wardrobe`.

**Tech Stack:** NestJS, Prisma, Zod + nestjs-zod, Vitest, real Postgres e2e.

**Spec:** `AGENTS/API_DESIGN.md` §6 (only names the routes; shapes below are my calls), §12 error codes; `AGENTS/DATABASE_SCHEMA.md` (`Outfit`, `OutfitItem` + XOR CHECK, cascades); `AGENTS/DATA_LIFECYCLE.md` §5 (R2 before row on delete); `AGENTS/SECURITY.md` (IDOR → 404, keys never exposed).

Branch: `feature/SEV-15-outfit-endpoints` off `develop`. Delivery: push → PR to `develop` → merge.

## Design decisions (spec gaps — my calls)

1. **Routes (all `JwtAuthGuard`):** `POST /outfits` (201), `GET /outfits` (paginated list — needed by the mobile Outfits tab, not in the doc), `GET /outfits/:id`, `DELETE /outfits/:id` (204).
2. **Create body:** `{ garmentIds: string[1..12 unique], name?: string(1..80), occasion?: Occasion }`. Server sets `source = WARDROBE`, `isGenerated = false`, `isSaved = true` (a manual outfit is a saved one). Client can never set source/score/preview/owner (`.strict()`).
3. **Garment rules:** every id must be one of the caller's garments, else `404 GARMENT_NOT_FOUND` (one error for "missing" and "not yours" — no enumeration). Every garment must be `READY` (which guarantees a `category`, needed by `OutfitItem.category`), else `409 GARMENT_NOT_READY` (new, additive). Items take the garment's category.
4. **Deterministic item order:** items are created with `createdAt = base + index ms`, so "order of `garmentIds`" is stable under the `(createdAt, id)` ordering that try-on already uses.
5. **Atomic create:** one nested Prisma `outfit.create({ items: { create } })`. A garment deleted between the check and the insert surfaces as FK `P2003` → mapped to `404 GARMENT_NOT_FOUND`.
6. **Soft cap:** 500 outfits per user → `400 OUTFIT_LIMIT_EXCEEDED` (mirrors the 500-garment cap; counted, not atomic — a soft abuse guard behind the 20/min throttle).
7. **Response (`OutfitResponse`):** `{ id, name, occasion, source, matchScore, isSaved, isGenerated, previewUrl, createdAt, items: [{ id, category, garment: { id, name, status, thumbnailUrl, processedImageUrl } | null, catalogItemId: string | null }] }`. URLs are signed at read time from stored keys; no R2 key, no `userId`. Catalog-backed items (future) show only `catalogItemId`.
8. **List:** `page`/`pageSize` (≤100), optional `occasion`, optional `isSaved` (boolean query), newest first `(createdAt desc, id desc)` — served by the existing `(userId, createdAt)` index. Always `userId = caller`.
9. **Delete:** `404 OUTFIT_NOT_FOUND` if not the caller's; deletes the outfit's R2 folder (`users/{u}/outfits/{id}/`, holds try-on renders) first, then the row (cascades items, cached renders, schedules, history). An in-flight try-on job for it simply finds nothing to cache (handler skips). Idempotent-ish: a second delete is 404.
10. **Throttle:** mutating routes 20/min; reads use the global default.

## Global Constraints
TypeScript strict, no `any`/`!`, explicit return types, Zod DTOs, Swagger + `@ApiBearerAuth`, controller thin → service → Prisma with `select`, envelope via interceptor / `paginated`, conventional commits, PR ≤ 2000 lines, explicit-path staging.

## Review Focus
- Another user's garment id in `garmentIds` never creates an item or leaks existence (Tasks 3, 5).
- A garment that isn't READY, duplicate ids, 0 or 13 ids, extra body keys → 4xx and **no outfit row** (Tasks 1, 3, 5).
- Deleting an outfit removes its cached try-on renders and R2 folder; deleting a garment later leaves a valid (possibly empty) outfit (Task 5).
- Responses never contain R2 keys or `userId`; another user's outfit id → identical 404 (Tasks 3, 5).
- Created outfit works with `POST /avatar/try-on` end to end (Task 5).

---

### Task 1: Shared types
**Files:** `packages/types/src/outfit.ts` (replace the empty stub), `__tests__/outfit.spec.ts`.
**Interfaces:** `createOutfitSchema = z.object({ garmentIds: z.array(z.string().min(1)).min(1).max(12).refine(unique), name: z.string().trim().min(1).max(80).optional(), occasion: z.nativeEnum(OCCASION).optional() }).strict()` / `CreateOutfitInput`; `outfitListQuerySchema = paginationQuerySchema.extend({ occasion: z.nativeEnum(OCCASION).optional(), isSaved: <booleanish> }).strict()` / `OutfitListQuery`; `OUTFIT_MAX_ITEMS = 12`; `interface OutfitItemResponse`, `interface OutfitResponse` per decision 7.
- [ ] Failing tests: valid minimal body; trims name; rejects empty/13 ids, duplicate ids, empty-string id, blank name, 81-char name, unknown occasion, unknown keys (`source`, `userId`, `isSaved`); list query defaults, `isSaved=true|false` strings parse correctly (`'false'` → false — avoid `z.coerce.boolean` trap), rejects bad occasion/pageSize 101.
- [ ] Implement; types test/typecheck/lint/build; commit `feat(types): add outfit request and response types`.

### Task 2: Exceptions
**Files:** `modules/outfit/exceptions/outfit.exceptions.ts` (+ `GarmentNotReadyException` 409 `GARMENT_NOT_READY`, `OutfitLimitExceededException` 400 `OUTFIT_LIMIT_EXCEEDED`; `OutfitNotFoundException` exists), spec. Reuse the wardrobe `GarmentNotFoundException`.
- [ ] Failing test for status+code of each; implement; commit.

### Task 3: `OutfitService` + view
**Files:** `modules/outfit/outfit.service.ts`, `outfit-view.service.ts`, specs.
**Interfaces:** `OutfitService.create(userId, input): Promise<OutfitResponse>`, `.get(userId, id)`, `.list(userId, query): Promise<{items; meta}>`, `.remove(userId, id): Promise<void>`; `OutfitViewService.toResponse(row): Promise<OutfitResponse>`.
- [ ] Failing unit tests: create — looks garments up by `{id in ids, userId}`; count mismatch → `GARMENT_NOT_FOUND` and nothing created; non-READY → `GARMENT_NOT_READY`; cap → `OUTFIT_LIMIT_EXCEEDED`; nested create payload (source WARDROBE, isGenerated false, isSaved true, items in request order with ascending `createdAt`, category from the garment); `P2003` → `GARMENT_NOT_FOUND`; list where-clause/filters/ordering/pagination/meta; get scoped `{id,userId}` → `OUTFIT_NOT_FOUND`; remove: not found → 404 before touching storage, `deletePrefix('users/{u}/outfits/{id}/')` called **before** `outfit.delete`, storage failure aborts without deleting the row; view: signed URLs only, no keys/userId in output, catalog item shows `catalogItemId` only, null garment.
- [ ] Implement; commit `feat(outfit): add outfit service`.

### Task 4: Controller + module
**Files:** `outfit.controller.ts`, `dto/*.dto.ts`, `outfit.module.ts`, `__tests__/outfit.http.spec.ts`.
- [ ] Failing HTTP tests (fake guard + services): 401 on all four routes; 400s (empty/duplicate/too many ids, unknown keys, bad query); 201 create returns envelope; list paginated envelope; 204 delete with empty body; error passthrough; OpenAPI lists `/api/v1/outfits` and `/api/v1/outfits/{id}` with bearer security.
- [ ] Implement; commit `feat(outfit): add outfit endpoints`.

### Task 5: End-to-end
**Files:** `apps/api/test/outfit.e2e-spec.ts` (domain `@e2e-outfit.test`).
- [ ] Cases: create → get → list (contains it, newest first) → delete; foreign garment id → 404 and no row; non-READY garment → 409 and no row; duplicates/13 ids/extra keys → 400; item order equals `garmentIds` order; responses contain no `users/` key or `userId`; foreign/unknown outfit id → identical 404; delete removes cached `TryOnRender` rows and calls R2 `deletePrefix` for the outfit folder; deleting a garment leaves the outfit with fewer items (and empty → `POST /avatar/try-on` gives `OUTFIT_NOT_READY`); **a created outfit renders**: `POST /outfits` → `POST /avatar/try-on` → 202.
- [ ] Full `pnpm typecheck/lint/build/test`; commit `test(outfit): add outfit e2e coverage`.

### Task 6: Docs, review, PR
- [ ] `API_DESIGN.md` §6 (shapes, rules, `GARMENT_NOT_READY`, `OUTFIT_LIMIT_EXCEEDED` in §12), `PROGRESS.md` (tick, changelog incl. the main promotion #27), `graphify update .`.
- [ ] Fresh Opus whole-branch review → fix Critical/Important; push; `gh pr create --base develop`; merge when green.
