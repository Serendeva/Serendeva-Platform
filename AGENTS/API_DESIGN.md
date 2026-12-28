# Séréndeva — API Design

> REST API endpoint specification, versioning, and contract documentation.

---

## 1. API Overview

| Property | Value |
|---|---|
| **Base URL** | `https://api.serendeva.com/api/v1` |
| **Protocol** | HTTPS (TLS 1.3) |
| **Format** | JSON |
| **Auth** | Bearer JWT |
| **Docs** | Swagger UI at `/docs` (OpenAPI at `/docs-json`); not served when `NODE_ENV=production` |
| **Rate Limit** | Per-endpoint, per-user (see Security doc) |

### 1.1 Cross-Cutting Request Rules

- **Pagination:** every list endpoint takes `?page=1&limit=20`; `limit` default **20**, hard max **100** (values above are clamped, not rejected). Responses carry the `meta` block. No list endpoint may return unbounded results.
- **Idempotency:** create-style POSTs that clients retry on flaky mobile networks (garment upload, body-metrics detect, avatar create, outfit create) accept an optional **`Idempotency-Key`** header (client-generated UUID). The API stores the first response for 24 h (`idem:*` Redis namespace) and replays it for retries with the same key; a reused key with a *different* body → `409 IDEMPOTENCY_CONFLICT`; a retry that arrives while the first request is still running → `409 IDEMPOTENCY_IN_PROGRESS` with `Retry-After: 5`. Failed requests are not stored (the key is released). Design: `docs/superpowers/specs/2026-10-20-idempotency-key-design.md`.
- **Correlation:** every response carries `X-Request-Id`. Include it in bug reports; it links logs, jobs (`traceId`), and Sentry events end-to-end.
- **Asset URLs are ephemeral:** any `…Url` field in a response is a **signed R2 URL that expires in 1 hour**, minted from the stored object key at read time. Clients must re-fetch rather than persist URLs (`DATABASE_SCHEMA.md` §3.6).
- **Dates/times:** ISO-8601 UTC everywhere; date-only fields (`YYYY-MM-DD`) are interpreted in the user's timezone.

---

## 2. Authentication Endpoints

Web clients receive the refresh token **both** in the response body and as an `HttpOnly`, `SameSite=Strict` cookie (`serendeva_rt`, path-scoped to `/api/v1/auth`) set on every one of the four endpoints below except `logout` (which clears it). Mobile clients ignore the cookie and pass the refresh token in the request body instead — `refresh`/`logout` accept whichever is present, cookie taking precedence. `refresh` and `logout` are Origin-checked (`SECURITY.md` §5.3) only when the cookie is present, so this doesn't affect mobile.

### `POST /auth/register`
Create a new consumer account. Rate-limited 5/min (`SECURITY.md` §5.2).

```json
// Request
{
  "email": "user@example.com",
  "password": "SecureP@ss123",
  "firstName": "Dimath",
  "lastName": "Jayasinghe"
}

// Response (201)
{
  "success": true,
  "data": {
    "user": {
      "id": "clxyz...",
      "email": "user@example.com",
      "firstName": "Dimath",
      "lastName": "Jayasinghe",
      "role": "CONSUMER",
      "isVerified": false
    },
    "accessToken": "eyJ...",
    "refreshToken": "eyJ..."
  }
}
```
Duplicate email → `409 USER_EMAIL_EXISTS` (see §12).

### `POST /auth/google`
Sign in or register via a Google ID token (obtained client-side by mobile's native Google Sign-In SDK or web's Google Identity Services — this endpoint does no redirect/callback handling itself).

```json
// Request
{ "idToken": "eyJhbGci..." }

// Response (200)
{
  "success": true,
  "data": {
    "user": { "id": "...", "email": "...", "firstName": "...", "lastName": "...", "role": "CONSUMER", "isVerified": true },
    "accessToken": "...",
    "refreshToken": "..."
  }
}
```

If the Google account's email matches an existing password-registered account, it is auto-linked (Google's `email_verified` claim is trusted as proof of ownership) rather than rejected.

### `POST /auth/login`
Authenticate and receive a token pair. Rate-limited 5/min, plus per-account exponential backoff after 5 consecutive failures (`SECURITY.md` §2.4).

```json
// Request
{ "email": "user@example.com", "password": "SecureP@ss123" }

// Response (200) — same shape as register's `data`
{
  "success": true,
  "data": {
    "user": { "id": "clxyz...", "email": "user@example.com", "firstName": "Dimath", "lastName": "Jayasinghe", "role": "CONSUMER", "isVerified": false },
    "accessToken": "eyJ...",
    "refreshToken": "eyJ..."
  }
}
```
Wrong password or unknown email → `401 AUTH_INVALID_CREDENTIALS` (both cases return the identical error — no account-existence oracle).

### `POST /auth/refresh`
Exchange a refresh token for a new pair (rotation: the presented token is single-use and revoked atomically on exchange; replaying it — or any token whose family has been revoked — rejects with `401` and revokes the whole family, per `SECURITY.md` §2.1).

```json
// Request — body optional if the serendeva_rt cookie is present (web); required for mobile
{ "refreshToken": "eyJ..." }

// Response (200) — note: no `user` field here, unlike register/login
{
  "success": true,
  "data": { "accessToken": "eyJ...", "refreshToken": "eyJ..." }
}
```
Invalid, expired, or reused token → `401 AUTH_REFRESH_TOKEN_INVALID`.

### `POST /auth/logout`
Revoke the current refresh token (idempotent — an already-revoked or unknown token is a no-op, not an error) and clear the cookie.

```json
// Request — same body shape as /auth/refresh
{ "refreshToken": "eyJ..." }

// Response (200)
{ "success": true, "data": { "success": true } }
```

### `POST /auth/verify-email`
Confirm email with the token from the verification email (sets `isVerified`). Registration succeeds and issues tokens immediately, but sensitive flows (body-photo upload, vendor features) require a verified email.

### `POST /auth/resend-verification`
Re-send the verification email (rate-limited: 3/hour).

### `POST /auth/forgot-password`
Send password reset email. **Always responds 200** whether or not the email exists — never leak account existence. Reset tokens are single-use, stored hashed, and expire in 30 minutes (`SECURITY.md` §2.4).

### `POST /auth/reset-password`
Reset password with token from email. On success, revokes **all** refresh-token families for the user.

### `POST /auth/change-password`
Change the password while signed in (JWT required). Rate-limited 5/hour. The current password is proven first through the same re-auth step as account deletion (`SECURITY.md` §2.4): wrong → `403 REAUTH_FAILED`, counted toward the login backoff; an account with no password (Google-only) gets the same 403.

```json
// Request
{ "currentPassword": "OldSecureP@ss1", "newPassword": "NewSecureP@ss1" }

// Response (200) — same shape as login's `data`: a fresh session for the calling device
{
  "success": true,
  "data": {
    "user": { "id": "clxyz...", "email": "user@example.com", "firstName": "Dimath", "lastName": "Jayasinghe", "role": "CONSUMER", "isVerified": true },
    "accessToken": "eyJ...",
    "refreshToken": "eyJ..."
  }
}
```
`newPassword` follows the registration rule (10–128 chars, not a commonly used password: `400 PASSWORD_TOO_COMMON`) and must differ from the current one (`400 PASSWORD_UNCHANGED`). On success **all** refresh-token families are revoked and the response carries the one new family; push tokens are deleted (as for a reset) and a "password changed" notice email is sent best-effort. Access tokens already issued stay valid until they expire (15 minutes).

---

## 3. User Endpoints

### `GET /users/me`
Get current user's profile. Never includes body metrics. `hasPassword` says whether the account has a password (`false` for Google-only accounts); the hash is never returned.

```json
// Response (200)
{
  "success": true,
  "data": {
    "id": "clxyz...", "email": "ada@example.com", "firstName": "Ada", "lastName": "Lovelace",
    "role": "CONSUMER", "isVerified": true, "hasPassword": true, "skinTone": "#c68642",
    "bodyDataConsent": false, "createdAt": "2026-07-07T08:00:00Z"
  }
}
```

### `PATCH /users/me`
Update profile: `firstName`, `lastName`, `skinTone` (`#RRGGBB` or `null` to clear). Any other key (`role`, `email`, `isVerified`) is ignored. Returns the updated profile. Rate limit 20/min.

### `PUT /users/me/consents/body-data`
Grant or revoke consent to collect body metrics and photos (`SECURITY.md` §7). Body `{ "granted": true | false }`; returns 200 `{ "bodyDataConsent": boolean, "grantedAt": "<ISO>" | null }`. Idempotent (re-granting keeps the original `grantedAt`). Revoking blocks further body-data writes (`CONSENT_REQUIRED`) but does not delete existing metrics — use `DELETE /users/me/body-metrics`.

### `PUT /users/me/body-metrics`
Create or update **manual** body measurements. Requires body-data consent (`403 CONSENT_REQUIRED`). Upsert semantics: omitted fields stay unchanged, `null` clears a field; at least one field is required, and a first write (no row on file yet) must contain at least one non-null measurement (`400`); unknown keys and `source` are rejected (`400`). Every write sets `source: "manual"`, `confidence: null`. Optional fields: `inseam`, `neckCirc`, `footLength`, `footWidth` (in addition to those below). Bounds (cm unless noted): height 50–260, weight 2–400 kg, chest/waist/hips 20–250, shoulderWidth 10–100, armLength 20–120, inseam 20–130, neckCirc 15–80, footLength 10–40, footWidth 4–20. Rate limit 20/min.

```json
// Request
{
  "height": 175.5,
  "weight": 72.0,
  "chest": 96.0,
  "waist": 82.0,
  "hips": 98.0,
  "shoulderWidth": 45.0,
  "armLength": 62.0,
  "source": "manual"
}

// Response (200)
{
  "success": true,
  "data": {
    "id": "clxyz...",
    "height": 175.5,
    "weight": 72.0,
    "chest": 96.0,
    "waist": 82.0,
    "hips": 98.0,
    "shoulderWidth": 45.0,
    "armLength": 62.0,
    "source": "manual",
    "confidence": null,
    "updatedAt": "2026-07-07T08:00:00Z"
  }
}
```

### `GET /users/me/body-metrics`
Get current body measurements (own data only; no consent needed to read). `404 BODY_METRICS_NOT_FOUND` if none on file.

### `DELETE /users/me/body-metrics`
Delete current body measurements. `204`, idempotent, no consent needed.

### `GET /users/me/preferences`
Get the caller's style preferences (own data only; consumer-private, never on vendor/analytics routes). Always `200`; no stored rows means empty lists and `updatedAt: null`.

```json
{
  "success": true,
  "data": {
    "preferredStyles": ["SMART_CASUAL", "SPORTY"],
    "dislikedColors": ["#FF0000"],
    "updatedAt": "2026-10-23T08:00:00.000Z"
  }
}
```

### `PUT /users/me/preferences`
Partial replace. Body: `preferredStyles` (≤ 8 distinct `GarmentStyle` values) and/or `dislikedColors` (≤ 12 distinct `#RRGGBB`, normalised to upper-case). A list that is sent replaces the stored one wholesale, a list left out is unchanged, an empty list removes it; at least one key is required, unknown keys and duplicates are `400 VALIDATION_ERROR`. Stored in `UserPreference` under `preferred_styles` / `disliked_colors` (`DATABASE_SCHEMA.md` §3.5), in one transaction. Returns the stored state (same shape as `GET`). Rate limit 20/min. A change makes today's cached daily suggestions stale: the next `GET /outfits/suggestions/daily` starts a new run.

### `POST /users/me/body-metrics/detect`
Upload front + side photos for AI body detection.

```json
// Request (multipart/form-data)
frontPhoto: <file>
sidePhoto: <file>
referenceObject: "A4_PAPER" | "CREDIT_CARD"

// Response (202 — Accepted, async processing)
{
  "success": true,
  "data": {
    "jobId": "job_abc123",
    "status": "QUEUED",
    "estimatedSeconds": 20
  }
}
```

> Photos are written **only** to the transient `tmp/body-photos/` prefix and destroyed after processing (SRS FR-09; `DATA_LIFECYCLE.md` §1). Requires prior body-data consent (`SECURITY.md` §7) and a verified email. Only one active `body:measure` job per user (`409 JOB_ALREADY_ACTIVE`).

### `DELETE /users/me`
Request account deletion (GDPR compliance). Requires the current password in the body. Responds **202**: the account is deactivated immediately (all sessions revoked), then fully purged by an async `user:purge` job after a **30-day grace period**; logging in again within the window cancels deletion. See `DATA_LIFECYCLE.md` §4.

```json
// Response (202)
{
  "success": true,
  "data": { "status": "DEACTIVATED", "purgeScheduledFor": "2026-08-07T10:00:00Z" }
}
```

### `POST /users/me/data-export` and `GET /users/me/data-export`
Export all of the user's own data (GDPR access and portability). **As built, this is two calls instead of the original single `GET`** (a `GET` must not start work): `POST` answers **202** with the new export and queues the `user:export` platform job; `GET` returns the newest export `{ id, status: PENDING|READY|FAILED|EXPIRED, requestedAt, readyAt, expiresAt, downloadUrl }`, where `downloadUrl` is a signed link (1 h) to `tmp/exports/{userId}/{exportId}.json` while the status is `READY`. It is polled rather than pushed: the export is not a `ProcessingJob` (platform jobs have no row there, so no `job:completed` event), its record is the `DataExport` row. One active export per user (`409 EXPORT_ALREADY_RUNNING`), 3 per rolling 24 h (`429 RATE_LIMIT_EXCEEDED`); the file auto-deletes after 7 days and with the account. Contents and exclusions: `DATA_LIFECYCLE.md` §4; field-level contract: `docs/API_REFERENCE.md`.

---

## 4. Wardrobe Endpoints

### `GET /wardrobe/garments`
List user's garments with filtering and pagination.

```
GET /wardrobe/garments?category=TOP&style=CASUAL&search=oxford&page=1&pageSize=20&sort=createdAt&order=desc
```

Filters: `category`, `style`, `season`, `isFavorite`, and `search` (case-insensitive substring of the name; trimmed, 1–60 chars, empty or whitespace-only is `400`; `%` and `_` are matched literally). `sort` is `createdAt` (default), `lastWornAt`, `wearCount` or `name`; `order` is `desc` (default) or `asc`. Ordering always ends on `id`, so pages never repeat or skip a row. A never-worn garment sorts as the oldest for `lastWornAt` (first ascending, last descending); unnamed garments always sort last for `name`.

```json
// Response (200)
{
  "success": true,
  "data": [
    {
      "id": "clxyz...",
      "name": "Blue Oxford Shirt",
      "category": "TOP",
      "style": "SMART_CASUAL",
      "primaryColor": "#4A90D9",
      "processedImageUrl": "https://r2.serendeva.com/...",
      "thumbnailUrl": "https://r2.serendeva.com/...",
      "wearCount": 12,
      "lastWornAt": "2026-07-01T00:00:00Z",
      "isFavorite": true,
      "status": "READY"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 47,
    "totalPages": 3
  }
}
```

### `POST /wardrobe/garments`
Upload a new garment photo for processing.

```
POST /wardrobe/garments (multipart/form-data)
image: <file>
name: "Blue Oxford Shirt" (optional)
```

### `GET /wardrobe/garments/:id`
Get garment details including metadata and 3D asset.

### `PATCH /wardrobe/garments/:id`
Update garment details (name, category override, favorite).

### `DELETE /wardrobe/garments/:id`
Remove garment from wardrobe.

### `GET /wardrobe/garments/:id/3d`
Get 3D asset URLs for a garment.

### `GET /wardrobe/stats`
Get wardrobe statistics (counts by category, most worn, etc.).

### `GET /wardrobe/analysis`
Closet insights computed from existing garment rows (no AI, no new tables); own garments only, rate limit 30/min. Built so far: counts (`totalCount`, `readyCount`, `favoriteCount`), usage (`wornLast30Days`, `unwornForDays30`, `neverWornCount`), the category and style mix (`byCategory`, `byStyle`), and two lists, `mostWorn` (up to 5) and `forgotten` (up to 10, never worn or unworn for 30+ days). Only `totalCount` includes garments that are not `READY`. The garments are normal `GarmentResponse` objects with signed image URLs. Field-by-field contract: `docs/API_REFERENCE.md` §4; shape shared as `wardrobeAnalysisResponseSchema` in `@serendeva/types`.

```json
// Response (200)
{
  "success": true,
  "data": {
    "totalCount": 12, "readyCount": 10, "favoriteCount": 3,
    "wornLast30Days": 6, "neverWornCount": 2, "unwornForDays30": 4,
    "byCategory": { "TOP": 5, "UNCATEGORIZED": 2 },
    "byStyle": { "CASUAL": 7, "UNSTYLED": 2 },
    "mostWorn": [ /* GarmentResponse */ ],
    "forgotten": [ /* GarmentResponse */ ]
  }
}
```

Not built yet: dominant colours (SRS FR-23 asks for them), which need a colour-aggregation decision.

### `GET /wardrobe/gaps`
Wardrobe gap report — missing essential categories with suggested items (SRS FR-25, Story 3.3).

```json
// Response (200)
{
  "success": true,
  "data": {
    "gaps": [
      { "category": "OUTERWEAR", "severity": "HIGH",
        "reason": "No rain-appropriate layer; 40% of your events this month are outdoors." }
    ],
    "generatedAt": "2026-07-08T10:00:00Z"
  }
}
```

### `GET /styles/recommendations`
AI-recommended style profiles for the user's body type + wardrobe (SRS FR-24, Story 3.2).

---

## 5. Avatar Endpoints

### `POST /avatar`
Create or regenerate avatar.

```
POST /avatar (multipart/form-data)
frontPhoto: <file> (optional — can use body metrics only)
sidePhoto: <file> (optional)
```

### `GET /avatar`
Get current avatar status and asset URLs.

```json
// Response (200)
{
  "success": true,
  "data": {
    "id": "clxyz...",
    "status": "READY",
    "meshUrl": "https://r2.serendeva.com/avatars/...",
    "thumbnailUrl": "https://r2.serendeva.com/avatars/...",
    "polyCount": 15000,
    "processedAt": "2026-07-05T10:30:00Z"
  }
}
```

### `POST /avatar/try-on`
Render the avatar dressed in a specific outfit. This is heavy 3D work → **async job, 202** (a GET must never trigger processing).

```json
// Request
{ "outfitId": "outfit_123", "output": "BOTH", "pose": "FRONT_STANDING" }

// Response (202)
{ "success": true, "data": { "jobId": "job_abc123", "status": "QUEUED", "estimatedSeconds": 30 } }
```

The API enqueues `avatar:render-try-on` on the `avatar` queue using the payload/result contract in `CONTRACTS_AND_EVENTS.md` §3.6. It must snapshot the current READY avatar mesh key and outfit items into the job payload; the worker never reads the database.

Result arrives via `job:completed` (or `GET /jobs/:jobId`) with signed preview/scene URLs minted from the stored R2 keys. Previously rendered try-ons for the same user/avatar/outfit/content version are returned from cache immediately with **200**:

```json
// Response (200)
{
  "success": true,
  "data": {
    "avatarId": "avt_123",
    "outfitId": "outfit_123",
    "previewUrl": "https://r2.serendeva.com/...",
    "sceneUrl": "https://r2.serendeva.com/...",
    "thumbnailUrl": "https://r2.serendeva.com/...",
    "cached": true
  }
}
```

Switched off (`TRY_ON_ENABLED=false`, the default until a worker handler exists) → `503 TRY_ON_UNAVAILABLE` before anything else, and no job is made. Preconditions: no avatar → `AVATAR_NOT_FOUND`; avatar not READY (or without a mesh) → `AVATAR_NOT_READY`; outfit missing or not owned → `OUTFIT_NOT_FOUND`; outfit has no renderable items → `OUTFIT_NOT_READY`; active try-on job for the same user/outfit → `JOB_ALREADY_ACTIVE`; 3 try-on jobs already active for other outfits → `JOB_QUEUE_LIMIT` (429). Rate limit 20/min.

**Renderable item:** a garment owned by the caller with `status = READY` and a `processedImageKey` (its 3D `meshKey`/`textureKey` are included when a 3D asset exists), or a vendor catalog item that has a 3D asset. Non-renderable items are omitted from the render; if none remain the outfit is `OUTFIT_NOT_READY`.

**Cache (200 vs 202):** one cached render is kept per user + outfit + `output` + `pose` (so alternating option sets do not evict each other). It is served (200) only when the avatar id, the avatar's last generation time (`processedAt`), and the renderable outfit items (ids, categories, asset keys, the garments' `processedAt` and 3D asset `updatedAt`, order) match the request — otherwise a new job is queued (202). Replacing the avatar, reprocessing a garment (even in place under the same key), adding/removing an item or asking for different options therefore never returns a stale image. A failed render never overwrites an older valid one.

**Stuck jobs:** a try-on job that has been *running* for 15 minutes (counted from the worker's `active` event) or has sat *queued* for 60 minutes (including a job whose start was never observed) is failed (`TIMED_OUT`) and removed from the queue the next time its owner requests any render (cache hits excluded), so a lost worker result can neither block an outfit nor hold a quota slot. A job merely waiting behind other users' work is not reaped.

**Contention:** simultaneous requests are serialised in the database; if conflicts persist after several jittered retries the API answers `503 SERVICE_UNAVAILABLE` (retry shortly) — never `JOB_QUEUE_LIMIT`, which means the per-user cap was really reached.

### `DELETE /avatar`
Delete current avatar.

---

## 6. Outfit Endpoints

### `GET /outfits/suggestions/daily`
Get AI-generated daily outfit suggestions.

```json
// Response (200)
{
  "success": true,
  "data": [
    {
      "id": "outfit_001",
      "matchScore": 92.5,
      "occasion": "DAILY",
      "source": "WARDROBE",
      "previewUrl": "https://r2.serendeva.com/outfits/...",
      "items": [
        {
          "id": "item_001",
          "category": "TOP",
          "garment": {
            "id": "gar_123",
            "name": "White Linen Shirt",
            "thumbnailUrl": "..."
          }
        },
        {
          "id": "item_002",
          "category": "BOTTOM",
          "garment": {
            "id": "gar_456",
            "name": "Navy Chinos",
            "thumbnailUrl": "..."
          }
        }
      ]
    }
  ]
}
```

### `POST /outfits/suggestions/event`
Get outfit suggestions for a specific event.

```json
// Request
{
  "calendarEventId": "evt_789",
  "includeVendorItems": true,
  "budget": 150.00,
  "currency": "USD"
}
```

### `POST /outfits`
Create a custom outfit from your own wardrobe garments. Responds **201** with the outfit.

```json
// Request (unknown keys are rejected: source/owner/score/preview are server-owned)
{ "garmentIds": ["gar_123", "gar_456"], "name": "Date night", "occasion": "DATE" }
```

- `garmentIds`: 1–12 **unique** ids, kept in the order given. Each must be one of the caller's garments (`404 GARMENT_NOT_FOUND` — the same error for "missing" and "not yours") and `READY` with a category (`409 GARMENT_NOT_READY`). `name` (≤ 80 chars, trimmed) and `occasion` are optional.
- The server sets `source = WARDROBE`, `isGenerated = false`, `isSaved = true`. About 500 outfits per user (`400 OUTFIT_LIMIT_EXCEEDED`; the count is checked, not locked, so parallel requests can overshoot slightly). Rate limit 20/min.
- The outfit is created atomically; a garment deleted mid-request yields `404 GARMENT_NOT_FOUND`.

```json
// Response item shape (also returned by GET /outfits and GET /outfits/:id)
{
  "id": "outfit_123", "name": "Date night", "occasion": "DATE", "source": "WARDROBE",
  "matchScore": null, "isSaved": true, "isGenerated": false, "previewUrl": null,
  "createdAt": "2026-10-18T08:00:00Z",
  "items": [
    { "id": "item_1", "category": "TOP", "catalogItemId": null,
      "garment": { "id": "gar_123", "name": "White Linen Shirt", "status": "READY",
                   "thumbnailUrl": "https://…", "processedImageUrl": "https://…" } }
  ]
}
```
Garment URLs are signed at read time; raw R2 keys and the owner id are never returned. Catalog-backed items (vendor catalogs, later) show only `catalogItemId` with `garment: null`.

### `GET /outfits`
List the caller's outfits, newest first. Query: `page` / `pageSize` (default 20, max 100), `occasion`, `isSaved` (`true|false`). Paginated envelope.

### `GET /outfits/:id`
Get one outfit. Another user's or an unknown id returns the same `404 OUTFIT_NOT_FOUND`. An outfit whose garments were all deleted still exists with `items: []` (it cannot be rendered: `OUTFIT_NOT_READY`).

### `POST /outfits/:id/save`
Save a suggestion to your collection.

### `POST /outfits/:id/wear`
Mark outfit as worn (adds to history).

### `DELETE /outfits/:id`
Delete an outfit: `204`. Its R2 folder (cached try-on renders) is removed first, then the row, which cascades its items, cached renders, schedules and wear history. If storage cleanup fails the outfit is kept so the delete can be retried. The folder is swept a second time after the row is gone, and a try-on render that finishes after its outfit was deleted has its files removed by the result handler, so no orphaned (still signable) render is left behind. Rate limit 20/min.

---

## 7. Calendar Endpoints

### `GET /calendar/events`
List upcoming events (from app + Google Calendar).

```
GET /calendar/events?from=2026-07-07&to=2026-07-31
```

### `POST /calendar/events`
Create a new event.

### `PATCH /calendar/events/:id`
Update event details.

### `DELETE /calendar/events/:id`
Delete event.

### `POST /calendar/sync/google`
Initiate Google Calendar sync (OAuth flow).

### `GET /calendar/events/:id/outfits`
Get outfit suggestions for a specific event.

---

## 8. Schedule Endpoints

The caller's outfit plan. An entry sits in a **slot**: the day's *general* slot (no event) or one **calendar event's** slot, and a slot holds one outfit, so a day can have one general outfit plus one per event (gym in the morning, wedding in the evening). Per-user only; no body data is involved. Row shape (`ScheduleEntry` in `@serendeva/types`) = the `GET /calendar/events/:id/outfits` row plus `calendarEventId`:

```json
{ "scheduleId": "sch_1", "date": "2026-07-10", "notes": "Company dinner", "calendarEventId": "evt_789",
  "outfit": { "id": "outfit_123", "name": "Navy suit", "occasion": "WEDDING", "matchScore": null, "previewUrl": "https://… (signed)" } }
```

### `GET /schedule`
Entries between two dates, both **required** and inclusive: `from=2026-07-07&to=2026-07-14` (`YYYY-MM-DD`, real dates; `to` ≥ `from`; at most **92 days** counting both ends, else `400 VALIDATION_ERROR`). Oldest day first, then in the order planned; paginated (`page`, `pageSize` ≤ 100, `meta.pagination`).

### `POST /schedule`
Schedule an outfit for a date.

```json
// Request (calendarEventId and notes optional; notes 1-500 chars; unknown keys are 400)
{
  "outfitId": "outfit_123",
  "date": "2026-07-10",
  "calendarEventId": "evt_789",
  "notes": "Company dinner"
}
```

Rules, in order: the outfit and the event must be the caller's (`404 OUTFIT_NOT_FOUND` / `404 CALENDAR_EVENT_NOT_FOUND`, identical for someone else's and unknown ids); with an event, `date` must be one of the event's days read in the **event's own timezone** (UTC when it has none; an end at exactly midnight does not reach the next day, so Google all-day events, whose end is exclusive, cover exactly their days), else `400 SCHEDULE_DATE_OUTSIDE_EVENT`; at most **400 entries dated today (UTC) or later** per user (`409 SCHEDULE_LIMIT_EXCEEDED`, a soft cap).

Slots: a general slot is `(user, date)`, an event slot is `(user, event)` whatever day inside the event. A taken slot is `409 SCHEDULE_SLOT_TAKEN`, **except** that the same outfit on the same date is the same plan again and answers `200` with the existing entry (a retry, a double tap; its notes are left as they were). Created: `201`. This is why the route needs no `Idempotency-Key`. The slot rule is enforced by two partial unique indexes (`DATABASE_SCHEMA.md` §4), so concurrent requests cannot both win. Rate limit 30/min.

### `DELETE /schedule/:id`
Remove a planned outfit. `204`; `404 SCHEDULE_NOT_FOUND` for someone else's and unknown ids alike. Rate limit 30/min. Deleting an outfit removes its entries; deleting a calendar event (including a Google sync or disconnect that removes it) removes the event's entry too, and never touches the day's general entry.

---

## 9. Vendor Endpoints (B2B — Stage 2)

### `POST /vendors/register`
Register as a vendor partner. **Implemented (BL-056).** The caller must be a signed-in consumer with a verified email; one transaction creates the vendor, a `VENDOR_ADMIN` membership and sets the account's role to `VENDOR_ADMIN`. `409 VENDOR_ALREADY_REGISTERED` when the account already belongs to a vendor or is not a plain consumer. Rate limit 5/hour. Exact shapes: `docs/API_REFERENCE.md` "Vendors".

### `GET /vendors/me`
Get vendor profile. **Implemented (BL-056).** Roles `VENDOR_MEMBER`, `VENDOR_ADMIN`; the first route that uses `@Roles` + `RolesGuard`.

### `POST /vendors/me/catalog`
Upload/sync product catalog. **Implemented (BL-057)** as one item per request (multipart, photo in `image`); bulk sync is not built. `GET /vendors/me/catalog/:id` and `PATCH` exist too; contract in `docs/API_REFERENCE.md`.

### `GET /vendors/me/catalog`
List vendor's catalog items. **Implemented (BL-057).**

### `PUT /vendors/me/catalog/:id`
**Implemented (BL-057).** Full update of a catalog item (create new items with `POST /vendors/me/catalog`; a POST to an id-addressed resource was a REST smell). `PATCH` for partial updates (stock, price).

### `DELETE /vendors/me/catalog/:id`
Remove a catalog item. **Implemented (BL-057).**

### `POST /vendors/me/size-charts`
Upload size chart for a category.

### `GET /vendors/me/analytics`
Get vendor analytics dashboard data. Query: `period` = `YYYY-MM` (default: current month). Types: `vendorAnalyticsResponseSchema` in `@serendeva/types`. **Implemented (BL-060):** `VENDOR_MEMBER` and `VENDOR_ADMIN`, 30/min, `Cache-Control: no-store`. The same aggregates are served to a vendor's own server at `GET /vendor-api/analytics` with its API key in `X-Api-Key`; events come from the shopper app through `POST /catalog/events` (strict `trackCatalogEventSchema`, user from the token, vendor from the item, `204` whatever happened). Details: `docs/API_REFERENCE.md`.

Every aggregate is a bucket that is either **visible** (`suppressed: false` plus its counts) or **suppressed** (`suppressed: true` and *no numbers*): a bucket derived from fewer than `ANALYTICS_K_ANONYMITY_MIN` (20) distinct users never carries a count (`DATA_LIFECYCLE.md` §6). Totals can be suppressed too.

```json
// Response (200)
{
  "success": true,
  "data": {
    "period": "2026-07",
    "totals": { "suppressed": false, "impressions": 15420, "clicks": 892, "clickThroughRate": 5.78 },
    "topCategories": [
      { "category": "TOP", "suppressed": false, "impressions": 6200, "clicks": 412 },
      { "category": "BOTTOM", "suppressed": true }
    ],
    "sizeDistribution": [
      { "size": "M", "suppressed": false, "share": 35 },
      { "size": "XXL", "suppressed": true }
    ]
  }
}
```

### `POST /vendors/me/api-keys`
Generate API key for FIM access. The plaintext `apiKey` is returned once, in this response only (`vendorApiKeyCreatedSchema`); only its hash is stored. **Implemented (BL-056):** `VENDOR_ADMIN` only, rate limit 5/hour, `Cache-Control: no-store`; the schema holds one key per vendor, so a new key replaces the old one at once; `403 VENDOR_INACTIVE` for a deactivated vendor. **Update (BL-060):** `GET /vendor-api/analytics` verifies it (`X-Api-Key`); no other route does yet.

### `DELETE /vendors/me/api-keys`
Revoke the vendor's API key: it stops working at once. **Implemented (BL-141):** `VENDOR_ADMIN` only, rate limit 5/hour, `204`, idempotent, allowed for a deactivated vendor (a leaked key can always be stopped). `GET /vendors/me` carries `apiKeyCreatedAt` (ISO instant, `null` when there is no key), never the key or its hash.

> **Request/response types for this section** live in `@serendeva/types` (`vendor.ts`, `size.ts`, `analytics.ts`) and are authored ahead of the endpoints: money is a decimal string (`"49.90"`), `productUrl` must be `https`, create bodies are `.strict()` (a client cannot set `vendorId` or `isVerified`), and no vendor-facing shape contains a user id or body measurement (a test walks every schema for forbidden field names). Catalog photo processing is the `catalog:process` job (`CONTRACTS_AND_EVENTS.md` §3.8).

---

## 10. Job Status Endpoints

### `GET /jobs`
List the caller's jobs, newest first (`queuedAt` desc). Query: `status` = `active` (QUEUED + PROCESSING) or one of `QUEUED|PROCESSING|COMPLETED|FAILED`; `type` = a job type from the registry; `page` / `pageSize` (default 20, max 100). Paginated envelope (`meta.pagination`). Clients call `?status=active` after every WebSocket (re)connect to reconcile missed events (§11). Jobs are pruned after 30 days (`DATA_LIFECYCLE.md` §3).

### `GET /jobs/:jobId`
Check async job status (owner only — a job id from another user, an unknown id or a malformed id all return the same `404 JOB_NOT_FOUND`, never 403, to avoid resource enumeration).

**What is (not) returned.** Only `id, type, status, progress, entityId, entityType, result, error, queuedAt, startedAt, completedAt`. The stored payload, input hash, trace id, attempts and raw worker result/error text never leave the server. `progress` is coarse: `100` once the job is terminal, otherwise `0` (worker progress is not persisted yet). `result` is a deny-by-default, per-type projection that is only present when `status = COMPLETED`:

| Job type | `result` |
|---|---|
| `garment:process` | `{ garmentId, category, primaryColor }` |
| `avatar:generate` | `{ avatarId }` |
| `avatar:render-try-on` | `{ avatarId, outfitId, previewUrl, sceneUrl, thumbnailUrl }` — URLs signed from the stored keys, and only if every key lies inside the job's own folder (otherwise `null`) |
| anything else | `null` until the type is given a projection |

`error` (FAILED jobs) is `{ code, message }`. Platform codes (`WORKER_FAILED`, `TIMED_OUT`, `ENQUEUE_FAILED`, `ATTEMPT_ABORTED`; `RESULT_KEYS_INVALID` and `RESULT_ASSET_MISSING` for a result whose files are not the job's own or were never left for the API; and for `body:measure` results the API refused to store: `LOW_CONFIDENCE`, `INVALID_MEASUREMENTS`, `INVALID_RESULT`, `CONSENT_REVOKED`) get a fixed message because their stored text can contain infrastructure detail; only the closed set of worker domain codes (`WORKER_ERROR_CODES`, e.g. `LANDMARKS_NOT_FOUND`) passes its user-facing message through (max 300 chars, and withheld if it mentions a storage path); every other code — including a missing, malformed or API-assigned `UNKNOWN` one — is reported with the generic message. A try-on `result` is also withheld unless the stored result is for the job's own outfit.

```json
// Response (200)
{
  "success": true,
  "data": {
    "id": "job_abc123",
    "type": "garment:process",
    "status": "COMPLETED",
    "progress": 100,
    "result": {
      "garmentId": "gar_123",
      "category": "TOP",
      "primaryColor": "#4A90D9"
    },
    "queuedAt": "2026-07-07T08:00:00Z",
    "completedAt": "2026-07-07T08:00:12Z"
  }
}
```

---

## 10a. Internal Endpoints (service-to-service — NOT public)

These are consumed **only** by the AI worker (`serendeva-ai` droplet) as a **fallback** way to report results; the primary channel is the BullMQ return value (`CONTRACTS_AND_EVENTS.md` §4.1), and the worker's callback client is built but no handler uses it yet. They are excluded from the public Swagger docs, mounted under `/internal`, HMAC-authenticated, and network-restricted. Clients (mobile/web) never call them.

### `POST /internal/jobs/:jobId/callback`
Worker reports terminal job state + result payload.

**Auth (exact construction — timestamp is *inside* the signed message so a captured body can't be re-stamped):**

```
signature = hex( HMAC-SHA256( key = INTERNAL_SERVICE_SECRET,
                              message = "${X-Serendeva-Timestamp}.${rawRequestBody}" ) )
```

Headers: `X-Serendeva-Signature`, `X-Serendeva-Timestamp` (unix seconds). Reject when skew > 300 s, on signature mismatch (constant-time compare), or body > 1 MB. No JWT. Replays within the window are harmless because the handler is **idempotent**: terminal job states are immutable — a duplicate report no-ops and still returns 200 (`CONTRACTS_AND_EVENTS.md` §4.3).

```json
// Request
{
  "type": "garment:process",
  "status": "COMPLETED",          // or "FAILED"
  "entityId": "gar_123",
  "result": {
    "processedImageKey": "users/u_1/garments/gar_123/processed.png",
    "category": "TOP",
    "primaryColor": "#4A90D9",
    "asset3DKey": "users/u_1/garments/gar_123/model.glb"
  },
  "error": null,
  "contractVersion": "1.3.0"       // job-payload contract version (see REPOSITORY_MANAGEMENT.md)
}

// Response (200)
{ "success": true }
```

> **BullMQ queue events are the single primary result channel**; this HTTP callback is the secondary/fallback path. The handler behind both channels is the same idempotent state machine, so double delivery can never double-apply side effects. Full payload/result registry: `CONTRACTS_AND_EVENTS.md`.

---

## 10b. Health Endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /health` | none | Liveness — process up, no dependency checks |
| `GET /health/ready` | none | Readiness — DB `SELECT 1` + Redis `PING`; deploy gate |

Unauthenticated, rate-limited, excluded from Swagger, and returns only `{ "status": "ok" }` — no version or topology details (`OPERATIONS_AND_RELIABILITY.md` §2).

---

## 11. WebSocket Events

### Connection

```typescript
// Client connects with JWT
const socket = io('wss://api.serendeva.com', {
  auth: { token: accessToken }
});
```

### Events (Server → Client)

The authoritative WebSocket contract (rooms, payload shapes, reconnect rules) lives in `CONTRACTS_AND_EVENTS.md` §5. Summary:

| Event | Payload | Description |
|---|---|---|
| `job:progress` | `{ jobId, type, progress, message? }` | Real-time job progress |
| `job:completed` | `{ jobId, type, entityId, result }` | Job finished successfully (emitted exactly once) |
| `job:failed` | `{ jobId, type, entityId, error: { code, message } }` | Job failed after final retry |
| `outfit:suggested` | `{ outfitIds, requestType }` | New outfit suggestions persisted |
| `notification` | `{ id, title, body, action? }` | General notification |

> **Reconnect contract:** WebSocket is a hint, not a source of truth. After (re)connecting, clients must reconcile via `GET /jobs?status=active` — a `job:completed` missed while offline must not strand a spinner.

### Push notifications (Expo)

| Endpoint | Description |
|---|---|
| `POST /notifications/push-tokens` | Register this phone (`{ token, platform }`); idempotent; moves a token another account holds to the caller; 10 phones per account |
| `DELETE /notifications/push-tokens` | Stop pushing to this phone (`{ token }` in the body, never the URL) |

Pushes are sent after a job ends (avatar, try-on, a failed photo) and when daily suggestions are ready; the text is generic and `data` is `{ type, targetId }` only. Full behaviour: `docs/API_REFERENCE.md` (Push notifications), `CONTRACTS_AND_EVENTS.md` §5.5, `SECURITY.md` §5.4b.

---

## 12. Error Codes

### 12a. Error Envelope

```json
{
  "success": false,
  "error": {
    "code": "GARMENT_NOT_FOUND",
    "message": "Garment with ID 'gar_123' not found",
    "timestamp": "2026-07-08T08:00:00.000Z",
    "path": "/api/v1/wardrobe/garments/gar_123",
    "requestId": "req_9f2c…"
  }
}
```

`requestId` is mandatory — it is the support handle linking the client error to server logs, the job `traceId`, and Sentry. Validation failures (`VALIDATION_ERROR`) additionally carry `error.details: [{ field, message }]`. Internal error messages are **never** passed through to clients in production (`INTERNAL_ERROR` is generic by design).

### 12b. Code Registry

| Code | HTTP Status | Description |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Request body/query failed schema validation (with `details`) |
| `AUTH_INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `ACCOUNT_SUSPENDED` | 403 | Sign-in refused: the account is suspended or was switched off without a deletion request (SECURITY.md §2.5); only after the password or Google token checks out |
| `AUTH_TOKEN_EXPIRED` | 401 | JWT access token expired |
| `AUTH_REFRESH_TOKEN_INVALID` | 401 | Refresh token revoked or expired |
| `AUTH_GOOGLE_TOKEN_INVALID` | 401 | Google ID token invalid, expired, or unverified email |
| `AUTH_VERIFICATION_TOKEN_INVALID` | 401 | Email verification token invalid or expired |
| `AUTH_RESET_TOKEN_INVALID` | 401 | Password reset token invalid or expired |
| `REAUTH_FAILED` | 403 | Password / Google confirmation for a sensitive action failed (account deletion, password change) |
| `REAUTH_RATE_LIMITED` | 429 | Too many failed confirmations on this account; wait before retrying |
| `PASSWORD_UNCHANGED` | 400 | New password equals the current one (`POST /auth/change-password`) |
| `PASSWORD_TOO_COMMON` | 400 | New password is on the short list of commonly used ones (register, reset, change) |
| `AUTH_FORBIDDEN` | 403 | Insufficient role permissions |
| `USER_NOT_FOUND` | 404 | User doesn't exist |
| `USER_EMAIL_EXISTS` | 409 | Email already registered |
| `GARMENT_NOT_FOUND` | 404 | Garment doesn't exist or not owned |
| `GARMENT_LIMIT_EXCEEDED` | 400 | Max garment count reached |
| `GARMENT_PROCESSING_FAILED` | 500 | AI processing error |
| `AVATAR_NOT_FOUND` | 404 | Avatar doesn't exist |
| `AVATAR_NOT_READY` | 409 | Avatar still processing |
| `AVATAR_GENERATION_FAILED` | 500 | Avatar generation error |
| `OUTFIT_NOT_FOUND` | 404 | Outfit doesn't exist |
| `OUTFIT_NOT_READY` | 409 | Outfit has no renderable items yet |
| `AVATAR_HEIGHT_REQUIRED` | 400 | A photo avatar request states no height and none is saved (`POST /avatar`) |
| `TRY_ON_UNAVAILABLE` | 503 | Try-on is switched off (`TRY_ON_ENABLED=false`): no worker renders it yet |
| `GARMENT_NOT_READY` | 409 | A garment in the request is still processing/failed or has no category |
| `OUTFIT_LIMIT_EXCEEDED` | 400 | Max outfit count (500) reached |
| `CALENDAR_SYNC_FAILED` | 502 | Google Calendar API error |
| `VENDOR_NOT_FOUND` | 404 | Vendor doesn't exist |
| `VENDOR_ALREADY_REGISTERED` | 409 | The account already belongs to a vendor, or is not a plain consumer account |
| `VENDOR_INACTIVE` | 403 | The vendor is deactivated; an API key cannot be minted and the catalog cannot be changed |
| `CATALOG_ITEM_NOT_FOUND` | 404 | Catalog item missing or another vendor's |
| `CATALOG_ITEM_CHANGED` | 409 | Another request changed the item's photo during this `PUT`; nothing was saved |
| `FILE_TOO_LARGE` | 413 | Upload exceeds max size (both the upload middleware and the image sanitizer report this) |
| `PAYLOAD_TOO_LARGE` | 413 | Any other request body over the server limit |
| `FILE_INVALID_TYPE` | 400 | Unsupported file format (magic-byte sniffed, not extension) |
| `JOB_NOT_FOUND` | 404 | Job doesn't exist or isn't owned by caller |
| `JOB_ALREADY_ACTIVE` | 409 | A job of this type is already queued/processing for this user |
| `JOB_QUEUE_LIMIT` | 429 | Per-user active-job quota reached (`OPERATIONS_AND_RELIABILITY.md` §5) |
| `IDEMPOTENCY_CONFLICT` | 409 | `Idempotency-Key` reused with a different request body |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | A request with this `Idempotency-Key` is still being processed; retry shortly |
| `EMAIL_NOT_VERIFIED` | 403 | Endpoint requires a verified email |
| `CONSENT_REQUIRED` | 403 | Body-data consent not granted — grant via `PUT /users/me/consents/body-data` (`SECURITY.md` §7) |
| `BODY_METRICS_NOT_FOUND` | 404 | No body metrics on file for the caller |
| `ACCOUNT_DEACTIVATED` | 403 | Account is pending deletion; granting body-data consent or writing body metrics is refused until the user logs in again |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests (also: daily outfit-suggestion runs or data exports used up) |
| `EXPORT_ALREADY_RUNNING` | 409 | A data export is already being prepared |
| `EXPORT_NOT_FOUND` | 404 | No data export was ever requested |
| `INTERNAL_ERROR` | 500 | Unhandled server error (generic message; details stay server-side) |
