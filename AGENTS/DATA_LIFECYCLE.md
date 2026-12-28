# Séréndeva — Data Lifecycle & Privacy Pipeline

> Where every piece of data is born, how long it lives, how it dies, and how the database and R2 stay consistent with each other. This document **resolves the SRS contradiction** between "photos are processed for analysis and not stored" (Scope, FR-09) and schema/flows that persisted photo URLs — the rule below is now authoritative.

---

## 1. The Photo Rule (authoritative resolution of SRS FR-09)

There are **two different kinds of photos** with opposite lifecycles. Conflating them caused the contradiction.

| Photo kind | Contains | Lifecycle |
|---|---|---|
| **Garment photos** (flat-lay clothing) | An object the user owns — not biometric | **Persistent.** Stored under `users/{userId}/garments/…`; they *are* the digital wardrobe. Deleted with the garment or the account. |
| **Body photos** (full-body, front/side) | The user's body — biometric-adjacent, Critical class | **Transient. Never persisted.** Uploaded only to `tmp/body-photos/{userId}/{jobId}/` (in the worker's own bucket once the worker-bucket split is on), consumed by exactly one `body:measure` / `avatar:generate` job, then destroyed. |

**Body-photo destruction is defense-in-depth (four layers):**
1. **Worker deletes** the input objects immediately after inference and attests with `photosDeleted: true` in the result (`CONTRACTS_AND_EVENTS.md` §3.4).
2. **R2 lifecycle rule** deletes anything under `tmp/body-photos/` after 24 h — catches crashed jobs and worker bugs. With the worker-bucket split the rule lives on the **worker** bucket, where the photos are, and that bucket's 1-day expiry also clears any result file the API never promoted. The API's orphan sweep deletes `tmp/body-photos/` older than a day in the worker bucket, and also in the assets bucket when the two differ. A second sweep deletes staged results (`users/` and `vendors/` older than a day) from the worker bucket; it **never runs when there is one bucket**, because there `users/` is the real data.
3. **The API deletes the folder itself the moment a `body:measure` or `avatar:generate` job ends** (completed, failed, timed out or cancelled), whatever `photosDeleted` says (`BodyPhotoCleanupListener`, on `job.ended`; the job types are `JOB_TYPES_WITH_BODY_PHOTOS`), so a misbehaving worker can no longer keep photos for a day.
4. **No schema column** may reference a body photo. The `Avatar` model stores no `frontPhotoUrl`/`sidePhotoUrl` (removed — see `DATABASE_SCHEMA.md`); only derived outputs (measurements, mesh) persist.

What persists from a body photo: numeric measurements (`BodyMetrics`), the generated avatar mesh. (The worker's detected `bodyType` is **not stored yet**: `BodyMetrics` has no column for it; add one with its own migration when a screen needs it.) What never persists: the pixels.

---

## 2. Upload Ingestion Pipeline (every image, no exceptions)

Order matters — this sequence also fixes the DB↔R2 orphaning flaw in the old flow (which uploaded to R2 *before* any DB record existed):

1. **Create the DB record first** (`Garment` with status `UPLOADING`, or the `ProcessingJob` for body photos). Now every object in R2 has an owning row from birth.
2. **Validate the file for real:** size ≤ 10 MB; **magic-byte sniffing** (`file-type` package) — never trust `Content-Type` or extension; allowed: JPEG/PNG/WebP; dimensions 300 px – 8192 px per side; reject animated images.
3. **Re-encode with `sharp`** before storage: strips **EXIF/GPS/XMP metadata** (a garment photo taken at home carries the user's home coordinates — this is a privacy control, not an optimization), normalizes orientation, converts to a canonical format, and neutralizes malformed-image parser exploits in one step.
4. **Stream to R2** under the key scheme (`CONTRACTS_AND_EVENTS.md` §6), `Cache-Control: private, max-age=0` on user assets.
5. **Update the record** (status `PROCESSING`) and **enqueue the job** with the object key.
6. On any failure mid-sequence: mark the record `FAILED`; the sweeper (§5) reconciles whatever half-state remains.

*(Stage-2 consideration, not MVP: NSFW/abuse screening on upload before human moderation exists. Note it, don't build it yet.)*

---

## 3. Retention Table (per entity)

| Data | Created | Deleted / expires | Mechanism |
|---|---|---|---|
| Body photos | body-measure/avatar upload | ≤ minutes (the worker deletes them after reading, self-reported `photosDeleted`). The API deletes the job's photo folder when a `body:measure` or `avatar:generate` job ends, whatever the outcome (`BodyPhotoCleanupListener`, #311). The nightly sweep deletes objects older than 24 h, so a left-over photo can last about 48 h; the 1-day R2 lifecycle rule is a manual owner step, not in the repo (`docs/SERVER_LANDING.md`). The job payload keeps the photo keys (not the photos) for 30 days | §1 — three layers |
| `BodyMetrics`, avatar mesh | job completion | account deletion, or user clears them | Cascade + prefix purge |
| Garment photos + records | upload | garment delete or account deletion | API deletes R2 objects then the row |
| Outfits, schedules, history | user/AI action | account deletion (history is user-clearable in settings) | Cascade |
| `DataExport` rows ("download my data") | `POST /users/me/data-export` | **pruned 30 days after the request** (`jobs:prune`); the file itself goes after 7 days (see `tmp/exports/*` below); both go with the account (cascade + prefix purge) | `platform` queue job + `ON DELETE CASCADE` |
| `ProcessingJob` rows | enqueue | **pruned after 30 days** (`jobs:prune`, nightly) — `payload`/`result` JSON can reference sensitive context; keep aggregate counts only | `platform` queue job |
| Refresh-token rows | login | **7 d after expiry**, then pruned (revoked rows too: a revoked row is the evidence that makes a replayed rotated token revoke its whole family, so it must live as long as the token could still be presented) | `jobs:prune` |
| `AuthEvent` rows (account security events) | a verification email is sent (sign-up or resend), a password reset is requested, a password is changed; each with the time, **IP address and user agent** of the request (#309); `consumedAt` when the link is used | **account deletion** (purge); no earlier pruning | Cascade with the user; left out of the data export |
| `OperatorEvent` rows | an operator suspends, lifts, requests erasure for or exports the account (#315): action, reason, operator (`--by`), time | **account erasure** (cascade) | Cascade with the user; in the data export without the operator's name |
| Suspended account (all its data) | an operator suspends it | **erased 12 months after `suspendedAt`** unless lifted (`SUSPENSION_RETENTION_DAYS`) | nightly `user:purge`, as for a deletion |
| `tmp/jobs/*`, `tmp/exports/*` | job/export | 7 d | R2 lifecycle rule (manual owner step, not in the repo; nothing in the code deletes an export file at 7 days; the purge deletes `tmp/exports/<userId>/` when the account is erased) |
| Push tokens (`PushToken`) | the app registers after sign-in | app sign-out, **account deletion request**, **account suspension** (SECURITY.md §2.5), **password reset or change**, Expo reporting the phone gone, the 11th phone of an account, or account purge (cascade). The sender also skips a deactivated account, so a lost event does not leave pushes going out. A token is a credential: never logged, never returned | API + `ON DELETE CASCADE` |
| Google OAuth tokens (`CalendarConnection`) | consent | user disconnects or account deletion → **also revoke at Google** | API call + row delete |
| `CatalogEvent` (impressions/clicks) | recommendation serving | raw events aggregated after 90 d, then deleted; aggregates keep no user id | nightly aggregation job. **Built (BL-060):** `POST /catalog/events` records them and `GET /vendors/me/analytics` aggregates them when asked. **Not built:** the nightly roll-up and the 90-day delete; the purge only clears `userId` |
| Logs (droplets) | runtime | overwritten as they rotate by size (`max-size 10m`, 5 files a container), with no time limit. nginx logs the path only (`no_query` format, the Referer without its query), and the API's request log replaces the value of `token`, `email` and the other credential parameters (#308), so the one-time code in an email link reaches no log | Docker log opts (`docker-compose.prod.yml`) |
| Sentry events | error | 30 d on the free Developer plan the project uses (90 d only on Team/Business) | Sentry retention |
| Database backups (`pg/serendeva-*.dump.enc` in the backup bucket) | nightly `pg-backup.sh` (`OPERATIONS_AND_RELIABILITY.md` §10) | **30 days** (`BACKUP_RETENTION_DAYS`), the newest 3 always kept; encrypted (AES-256, key held offline) | the backup script; set an R2 lifecycle rule on the bucket to expire objects after 35 days as a second layer. See "Backups and erasure" below |

---

## 4. Account Deletion (GDPR/PDPA — `DELETE /users/me`)

Deleting a user touches hundreds of R2 objects and every table — it cannot be a synchronous request (the old spec implied it was). Flow:

1. `DELETE /users/me` (re-auth with current password required) → **soft-deactivate now**: `isActive = false`, all refresh-token families revoked, access tokens refused (as built: `JwtStrategy` checks `isActive` on every request, one primary-key lookup, instead of a Redis blacklist, so there is no marker to expire or to clear on reactivation), the account stops working everywhere (every authenticated route and the Socket.io handshake refuse it; there is no global query scoping, so code that reads a user by id directly must check `isActive` itself). Respond `202` with the grace-period end date.
2. **30-day grace period** (industry standard; protects against account-takeover deletions and remorse). Logging in again within the window cancels deletion and reactivates. A pending deletion is the only inactive state a sign-in undoes: a suspended account (SECURITY.md §2.5) stays off, and a suspension neither requests nor cancels a deletion. Re-auth is the password, or a fresh Google ID token for the linked account when the user has no password (`403 REAUTH_FAILED` otherwise; wrong guesses share the login backoff).
3. On expiry, the nightly `user:purge` job (in the `platform` queue; a scan of every account past its 30 days, and of every account suspended for more than 12 months (#315, `SECURITY.md` §2.5), not one job per user) runs per account. **As built:** it first *claims* the account (`purgeStartedAt`, an atomic conditional update; from then on signing in can no longer reactivate it, and a claim older than an hour is treated as abandoned so a crashed run is finished by the next one), then, in order:
   a. Revoke Google OAuth grant (if connected).
   b. Delete R2 prefix `users/{userId}/` (paginated batch delete).
   c. Delete DB rows — the `onDelete: Cascade` graph from `User` handles domain tables.
   d. Anonymize what must survive: `CatalogEvent` rows lose their user reference (vendor aggregates stay truthful without identity).
   e. Clear Redis: `UNLINK` the account's exact keys (`rl:login-fail:`, `auth:verify:`, `auth:pwreset:`); done *before* the database step so a crash leaves nothing a re-run cannot repeat. No keyspace scan: the other per-user namespaces (`idem:`, `cache:*`) expire within 24 h and an account inactive for 30 days cannot create new ones.
   f. Write a minimal tombstone (`DeletedAccount`: HMAC-SHA256 of the lowercased email under `TOMBSTONE_HMAC_SECRET`, plus the deletion time) for legal/abuse defense — no other PII. A bare hash of an email can be guessed from a list of emails, so the hash is keyed; the job refuses to run with no secret or one shorter than 32 characters. Re-registering and being erased again keeps the date of the first erasure; rotating the secret means old tombstones no longer match the same email.
   Steps c, d and f run in **one database transaction** together with `ProcessingJob` row deletion (those rows have no foreign key to the user), and the user row is deleted last. Order differs from the list above in one place: R2 (b) is deleted before the rows, as §5 requires, and Redis before the transaction.
4. Purge failures alert (Sentry) and retry; a half-purged account is a compliance incident, not a warning.

**Backups and erasure (as built).** A nightly encrypted `pg_dump` is kept for 30 days, so **an erased account can still exist inside a backup for up to 30 days after its purge** (the backup runs at 04:30 UTC, after the 03:30 purge, so the window starts with the next backup: an account purged tonight is absent from tonight's dump and present in the ones taken before it). That is the documented retention, not a leak: backups are encrypted, in a bucket with its own credentials, never read except by a restore, and no backup is restored into a live system without the steps below. What a restore must do:
- The purge scan selects accounts by `isActive = false` and either `deletionRequestedAt` past the grace period or `suspendedAt` more than 365 days ago (#315), nothing else. So an account whose deletion was **requested before the backup** comes back deactivated and the next nightly `user:purge` erases it again with no manual step (R2 prefix, Redis keys, tombstone).
- An account whose deletion was **requested after the backup** is restored as an ordinary active account: the request is not in the dump. The `deleted_accounts` tombstones do not help here, they hold only a keyed email hash and no user id, and re-registering an erased email is allowed, so a matching hash does not mean "erase this row". **There is no ledger of erased account ids outside the database today** (the purge logs counts, not ids), so after a restore someone has to re-apply these requests from support records. *Open item:* write the erased user ids (not emails) to a log or table that survives a restore, then have the restore runbook replay it.
- Suspensions, lifts and operator erasure requests made **after the backup** are not in the dump: re-apply them from the operator's own record (the `account` commands run since the backup) before the next 03:30 purge, or a lifted account could be suspended again with its old date, and a suspension or an erasure request could be lost.
- Accounts purged after the backup also come back with rows that point to R2 files already deleted; that is another reason to restore only the newest backup and to keep `ORPHAN_SWEEP_MODE=off` until the restore is verified.

**Data export** (`POST` + `GET /users/me/data-export`; **as built**): `POST` writes a `DataExport` row (`PENDING`; a partial unique index allows one `PENDING` row per user) and queues `user:export` on the `platform` queue (jobId = the export id). The job loads the row (the account comes from the row, never from the payload; an account pending deletion gets nothing written), assembles the file in id-ordered pages of 200 rows (no unbounded query; a section stops at 20,000 rows and is named in `truncated`), parses it through the strict `dataExportFileSchema` (a column that slipped into a query fails the export instead of reaching the file), writes it with one atomic PutObject to `tmp/exports/{userId}/{exportId}.json` and flips the row `PENDING -> READY` in one conditional update (`expiresAt = readyAt + 7 d`). Idempotent: one fixed key, so a retry overwrites; a row that is no longer `PENDING` is left alone (terminal states are immutable); if the conditional update matches nothing (timed out meanwhile) the file just written is deleted. The last BullMQ attempt marks the row `FAILED` (`EXPORT_FAILED`) and deletes any file. A `PENDING` row older than 15 minutes is failed (`TIMED_OUT`) when its owner next calls `POST` or `GET`, so a lost job never blocks the user. Quota: 3 non-failed exports per rolling 24 h. The DB stores the **key**; `GET` mints a 1-hour signed link while the status is `READY` (`EXPIRED` is derived once `expiresAt` has passed). The file is auto-deleted after 7 days (R2 lifecycle rule) and by `user:purge` (`tmp/exports/{userId}/`); rows go with the user (cascade) or after 30 days (`jobs:prune`).
**What the file holds** (own data only, `exportVersion: 1`): profile (no password hash, no verification or reset secrets), linked sign-in providers by name, body-data consent and its time, body-metrics values, style preferences, avatar status and model keys (never a body photo: those are transient and never stored), garments with attributes, wear counts, measurements and 3D keys, outfits and their items, outfit history and schedules, calendar events, calendar-connection status (provider and dates; **never** the Google tokens), auth events (kind and time only; no IP or user agent), operator events (suspend, lift, erasure request, export: action, reason and date; never the operator, #315), and processing-job history (type, status, times; no payload or result). **Never exported:** password hash, refresh tokens, push tokens, Google credentials, other users' data, vendor catalog data. **Images are listed as R2 keys, not links** (keys-not-URLs, and a link baked into a stored file would outlive its 1-hour life); the original wording "signed originals" is therefore not done in v1: picture URLs come from the wardrobe endpoints, which sign on request. Not included in v1: try-on renders (derived images) and per-device push registrations.

---

## 5. DB ↔ R2 Consistency (the two-phase-write problem)

There is no transaction spanning Postgres and R2. Ordering (§2) plus a nightly reconciler bounds the damage:

**`assets:sweep-orphans`** (nightly, `platform` queue):
- Rows stuck in `UPLOADING` > 24 h → mark `FAILED`, delete any partial R2 objects. **(built)**
- Jobs stuck `QUEUED`/`PROCESSING` beyond thresholds (`OPERATIONS_AND_RELIABILITY.md` §4.1) → mark `FAILED` (`TIMED_OUT`), notify user. **(built:** candidates are `PROCESSING` for 15 min, or `QUEUED`/never-seen-starting for 60 min; each is checked against BullMQ before anything is decided: still waiting/delayed/running = left alone, finished or failed in BullMQ = its real result is applied, gone from BullMQ = failed `TIMED_OUT` through the normal result path so the garment/avatar is marked and the owner gets `job:failed`. A job whose type has no result handler stays open and fails the sweep, so the alert fires.)
- R2 objects under `users/` with no owning row (compare against DB by key path) older than 24 h → delete, count in metrics. **(built, `R2OrphanSweeper`:** walks the `users/` listing page by page; the owner is read from the ids in the key path (`garments/{id}`, `avatar/{id}`, `outfits/{id}`, `outfits/{id}/try-on/{jobId}`) and looked up by primary key, and a key counts as owned only if a row stores that exact string (garment image keys, `Garment3DAsset`, avatar mesh/thumbnail, outfit preview, `TryOnRender`). So a superseded try-on render folder, an old file name in a live garment folder, a file under another user's id and everything of a deleted row are orphans. Never judged: objects younger than 24 h or with no modification time, keys of a shape the sweep does not know (counted and logged, a signal that a new key type needs adding), and the whole folder of a row still being built (garment `UPLOADING`/`PROCESSING`, avatar `PENDING`/`GENERATING`, a try-on whose job is `QUEUED`/`PROCESSING`). Safety: orphans are collected first; a circuit breaker (≥ 20 objects judged and more than half unowned) deletes nothing and fails the job, because that points at a wrong database or a leaking code path; each chunk is re-checked immediately before it is deleted; one run deletes at most 5,000 (the rest waits for the next night, not a failure). Logs and errors carry counts, never keys. **Mode (`ORPHAN_SWEEP_MODE`): `dry-run` by default (judges and counts, deletes nothing), `delete` only when set to exactly that, `off` skips the walk (set it before restoring a database backup).** The job is not retried when it fails, so a retry cannot repeat the deletes.**)** Also built: transient `tmp/body-photos/` objects older than 24 h are deleted (third layer behind the worker and the R2 lifecycle rule, §1). A rising orphan count means a code path is leaking — investigate, don't just sweep.
- Deletion inverts the order: **delete R2 objects first, then the row.** A dangling row (asset gone) is visible and fixable; an orphaned object (row gone) is invisible cost and a privacy liability — prefer the failure mode you can see.

---

## 6. Vendor Analytics Anonymization (SRS NFR-14, Story 6.3)

The B2B dashboard must be **irreversibly aggregate**. Pipeline:

1. Raw `CatalogEvent` rows (impression/click, catalogItemId, category, coarse context) are written by the recommendation/redirect paths. They carry a user reference **only** for dedup/attribution and are never queryable by any vendor-facing endpoint — enforced by module boundary: the analytics module reads **only** the aggregate tables, never consumer tables.
2. A nightly aggregation rolls events into `(vendorId, period, dimension)` aggregate rows: impressions, clicks, CTR, category popularity, size-recommendation distribution.
3. **k-anonymity floor: k = 20.** Any aggregate bucket derived from fewer than 20 distinct users in the period is suppressed (rendered as `—`), because "size distribution for XXL raincoats in July" with n=2 *is* personal data. The floor is a constant in the analytics module (`ANALYTICS_K_ANONYMITY_MIN`), covered by a test.
   **Complementary suppression.** Hiding a bucket is not enough if a visible total gives it away: size shares that add up to 100 reveal one hidden size (`100 − Σ visible`), and visible `totals` minus the visible categories reveal one hidden category. In any dimension that adds up to a visible total, the suppressed buckets together (their distinct users, counted once) must stand for at least k users, because that is what `total − Σ visible` hands over: when they do not, also suppress the next-smallest visible bucket (or fold suppressed buckets into an `other` bucket shown only if it covers at least k users). One suppressed bucket, or two that share the same few people, is therefore never left alone. The response *types* guarantee a suppressed bucket carries no number; this rule is the analytics module's job and needs its own test.
**Built (BL-060, 2026-12-28), and where it differs from the pipeline above.** Events are written by `POST /catalog/events` (the shopper app; the user comes from the token and the vendor from the item, so "distinct users" counts real accounts, and a vendor's own staff and a repeat inside a minute are not recorded). Aggregation is done **on read for one month**, not nightly into aggregate tables: `AnalyticsService` is the only code that reads the raw events, it counts distinct users per bucket in `analytics-aggregation.ts` (a pure function, tested for the floor at 19 and 20 users and for complementary suppression), and its output is run through `vendorAnalyticsResponseSchema` once more. The nightly roll-up, the 90-day delete and the size-chart-based size widget remain. Not covered by the floor: a vendor comparing two months can still difference a count that moves by one person; account creation is the cost of inflating a bucket (a verified email is required to report an event); and **the vendor controls its own grouping**: a category edit moves an item's events to another bucket, and deleting an item deletes its events (database cascade), so a vendor that changes its catalog between two reads of the same month can difference the counts of a single item, below the floor. The fix is the frozen per-period roll-up above (a read after the month closes cannot be re-bucketed), or copying the category onto the event when it is written and keeping events when an item is deleted; neither is built, so this is the residual risk of the on-read design.
4. Forbidden in any vendor-visible output, permanently: user identifiers (raw or hashed), body measurements, individual wardrobe contents, per-user event trails, free-text user input.

---

## 7. Practical Constraints on the "Prisma only" Rule

Three lifecycle requirements need SQL that Prisma's schema DSL cannot express. **Carve-out:** hand-written SQL is permitted **inside generated migration files only** (`prisma migrate dev --create-only`, then edit) — never at query time:

1. **`OutfitItem` XOR constraint:** `CHECK ((garment_id IS NULL) <> (catalog_item_id IS NULL))` — exactly one source per item, enforced by the DB, not just the service.
2. **Case-insensitive email uniqueness:** unique index on `lower(email)` (plus normalize-to-lowercase at the API boundary — `User@X.com` and `user@x.com` must be one account).

3. **Partial unique indexes** (Prisma has no `WHERE` on `@@unique`): "at most one in-flight X" rules that must hold under concurrent requests, e.g. one active try-on render per outfit and one `PENDING` `DataExport` per user. Terminal rows fall out of the index.

Every such migration gets a comment linking to this section. Application code still never issues raw SQL.
