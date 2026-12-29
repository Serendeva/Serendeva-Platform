# B2B backlog: what is not built yet

For whoever continues the vendor (B2B) side of Séréndeva. The B2B slice is small on purpose: a vendor can register, keep one API key, manage its catalog and read k = 20 analytics. This file lists what is missing, so the next task can be picked from it without asking anyone.

Every line was checked against the code on 2026-12-29: `develop` at `705f441`, plus the open web pull requests named below (#320, #321 and #328). Check a line against the code again before you start it, and update this file when a line is done.

**Points** are the issue's story points. **est.** marks an estimate made for this file, on an issue opened with it.

## Built, for orientation

| Area | Routes and pages | Issue |
|---|---|---|
| Vendor registration and profile | `POST /vendors/register` (the caller becomes `VENDOR_ADMIN`), `GET /vendors/me` | BL-056 (#202) |
| One API key per vendor | `POST /vendors/me/api-keys` (shown once, stored as a hash), `DELETE /vendors/me/api-keys`; web `/api-keys` | BL-056 (#202), BL-141 (#231) |
| Catalog, with photo upload | `POST`/`GET /vendors/me/catalog`, `GET`/`PUT`/`PATCH`/`DELETE /vendors/me/catalog/:id`; web `/catalog`, `/catalog/new`, `/catalog/[id]` (PRs #320 and #321) | BL-057 (#171), BL-142 (#232) |
| Analytics, k = 20 | `POST /catalog/events` (shopper app), `GET /vendors/me/analytics`, `GET /vendor-api/analytics` (API key in `X-Api-Key`); web `/analytics` (PR #328) | BL-060 (#179), BL-143 (#233) |
| Worker side of `catalog:process` | In `serendeva-ai`, merged 2026-12-28 | BL-118 (serendeva-ai #46) |

Contracts and routes: `docs/API_REFERENCE.md` (what exists) and `AGENTS/API_DESIGN.md` §9 (what was planned). Roles and data isolation: `AGENTS/SECURITY.md`.

## Not built

A line's dependencies in this table sit above it.

| Area | What exists | What is missing | Route or page | Points | Depends on | Issue |
|---|---|---|---|---|---|---|
| Catalog queue listener | `LISTENED_QUEUES` in `apps/api/src/modules/jobs/queue-events.listener.ts` is `garment`, `body`, `avatar`, `outfit`: every queue that has a registered `JobResultHandler` | Add `catalog`, so `catalog:process` results reach `JobResultService`. That service answers `no-handler` for them until BL-058 registers a handler, so ship the two together | none (jobs module) | 1 | none | BL-054 (#173) |
| Data-isolation audit | Analytics and catalog routes exist | Check that body data is absent from vendor and analytics responses, logs and sockets for what exists now; re-run it after each new B2B route (the shopper route and the size module below) | none | 3 | none | BL-067 (#184) |
| Catalog photo processing (`catalog:process`) | The contract in `@serendeva/types`; the worker handler (BL-118); a catalog item stores its original photo in `imageKey`; responses already carry `has3dAsset` (true when a `Catalog3DAsset` row exists) | Enqueue on create and on photo replace, and a `JobResultHandler` that applies the result idempotently. The result carries `processedImageKey` and `thumbnailKey`, but `CatalogItem` has no thumbnail column (only `Catalog3DAsset.thumbnailKey` exists): add one with a migration, and decide whether `imageKey` moves to the processed image. The routes accept `generate3d` but ignore it (`vendor-catalog.service.ts`); writing `Catalog3DAsset` needs a decision on 3D for vendors first | none (vendor module) | 3 | BL-054 | BL-058 (#174) |
| Shopper side of analytics | `POST /catalog/events` takes impressions and clicks (user from the token, vendor from the item). The recommendation contract has `catalogCandidates` (`contracts.ts` in `@serendeva/types`), always `[]` today (`recommendation-input.service.ts`); `OutfitItem.catalogItemId` exists, and try-on reads a catalog item's 3D asset (`try-on-input.ts`). `AGENTS/PROJECT_IDEA.md` plans vendor items inside recommendations, with a redirect to the vendor and attribution | Decide where vendor items appear, fill `catalogCandidates` or add a shopper route, show the items in the app with the redirect, and post the events. The app shows no vendor item and never posts an event, so every vendor's analytics stay empty until this lands | API: the recommendation input or a shopper route (not designed); mobile: where items appear, plus the events | est. 5 | A product decision on where vendor items appear; BL-067's rules for the new route | #322 |
| Size charts and cross-vendor sizes | Models `SizeChart` (vendor, category, `sizeMap` JSON) and `SizeRecommendation` (one per outfit item); types in `size.ts`; `SizeModule` is empty | `POST /vendors/me/size-charts` (in `API_DESIGN.md` §9), rule-based mapping between vendors, and writing `SizeRecommendation` rows. Nothing writes them today. The analytics `sizeDistribution` counts only recommendations on outfit items that point to the vendor's catalog items, so it stays empty until this line and #322 both land. Body data never goes back to a vendor | API `size` module; web: a size-chart page (not designed) | 3 | BL-067's rules (#184), and BL-067 re-run after; #322 for `sizeDistribution` to fill | BL-059 (#175) |
| Catalog event roll-up and retention | Raw `CatalogEvent` rows, each with the shopper's user id; the analytics routes count them on read, one month at a time; the account purge clears `userId` | The nightly roll-up into aggregates with no user id, and deleting raw events after 90 days, as `AGENTS/DATA_LIFECYCLE.md` §3 promises. A frozen roll-up also closes the residual risk in DATA_LIFECYCLE §6: a vendor that changes or deletes items between two reads of a month can difference one item's counts below the floor | none (a scheduled job in the analytics module) | est. 5 | none | #329 |
| Vendor profile edit | `GET /vendors/me` (name, slug, `logoUrl`, `websiteUrl`, contact email); web `/settings` has only the theme and a line saying vendor settings are not available yet | `PATCH /vendors/me` for name, website and contact email (slug stays), and a vendor section in `/settings`. A logo needs an upload and a column holding an R2 key: `logoUrl` stores a URL, which the keys-not-URLs rule forbids | `PATCH /vendors/me`; web `/settings` | est. 3 | none | #323 |
| Vendor members | `VendorMember` (one vendor per user), roles `VENDOR_ADMIN` and `VENDOR_MEMBER`, `RolesGuard` on the vendor routes. The role lives in two places: `RolesGuard` checks `User.role` (`vendor.service.ts` sets it on registration), and `VendorMember.role` is a separate field | Invite by email, accept, list, change role and remove; the last admin cannot leave; web members page. Keep `User.role` and `VendorMember.role` in step, and set `User.role` back to `CONSUMER` when a member is removed | `/vendors/me/members` (not designed); web page | est. 5 | none | #324 |
| Reduced admin | `AccountSuspensionService`, used by the operator CLI (`apps/api/src/cli/account.ts`); `AdminModule` has no routes | Bull Board behind the admin role. Account actions stay in the CLI on purpose (`AGENTS/SECURITY.md` §2.5: no HTTP route). The role matrix (SECURITY.md §3.2) gives `ADMIN` read access to vendor catalogs and analytics; no route provides it, so build it here or change the matrix | admin module | 1 | Approval of the `@bull-board` dependency (BL-125) and a decision on the board's privacy risk | BL-061 (#176) |
| Vendor verification and deactivation | `Vendor.isVerified` (default `false`), returned by `GET /vendors/me`; nothing sets it and nothing depends on it. `Vendor.isActive`: the vendor API key guard answers `VENDOR_INACTIVE` and catalog events skip an inactive vendor, but nothing sets it to `false` | A way for an operator to verify a vendor and to deactivate one (a CLI command like `cli/account.ts`, or an admin route), and a decision on what verification unlocks | admin module or the CLI | est. 2 | That decision; BL-061 if it becomes a route | #325 |
| Vendor dashboard | Web `/dashboard` reads the signed-in person's own wardrobe and avatar (`dashboard-overview.tsx`), which a vendor account does not use | A vendor overview: catalog counts, this month's totals (`useVendorAnalytics`, in #328), API key status, links to each page | web `/dashboard` | est. 3 | BL-143 (#328) | #326 |
| API e2e for the vendor module | `apps/api/test/vendor.e2e-spec.ts` (registration, profile, roles, key creation and revoke, catalog) and `analytics.e2e-spec.ts` | Compare with the card's list and close it with that evidence | none | 2 | none | BL-145 (#235) |

## Designed in outline only

- **The FIM API and bulk catalog sync.** Only `GET /vendor-api/analytics` accepts the vendor API key. `AGENTS/API_DESIGN.md` §9 says the key is for FIM access and that bulk catalog sync is not built, `docs/API_REFERENCE.md` says the FIM-facing routes are not built, and `AGENTS/SECURITY.md` sets a B2B API limit of 1000 requests a minute. None of these routes has a contract yet: design one in `API_DESIGN.md` before building it.

## Not planned

- **Charts on `/analytics`.** The page shows tables. Charts need Recharts, a new dependency that has to be approved first, and `AGENTS/DESIGN_SYSTEM.md` §5.3 asks for a table next to every chart anyway.
