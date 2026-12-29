# Séréndeva API Reference (implemented endpoints)

> **This file documents what the API does today**, derived from the code. The design intent and not-yet-built endpoints live in [`AGENTS/API_DESIGN.md`](../AGENTS/API_DESIGN.md); the cross-repo job/WebSocket contract lives in [`AGENTS/CONTRACTS_AND_EVENTS.md`](../AGENTS/CONTRACTS_AND_EVENTS.md). Live OpenAPI (Swagger) is served by the API at `/docs`.
>
> **Keeping it current:** a test (`apps/api/src/docs/__tests__/api-reference.spec.ts`) fails if a controller route is missing from this file, or this file documents a route that no longer exists. Every PR that adds, removes or changes an endpoint updates this file (see the PR checklist).

**Last verified against the code:** 2026-10-23

## Contents

1. [Conventions](#1-conventions)
2. [Auth](#2-auth) · 3. [Users](#3-users-profile-consent-body-metrics) · 4. [Wardrobe](#4-wardrobe) · 5. [Avatar & try-on](#5-avatar--try-on) · 6. [Outfits](#6-outfits) · 7. [Jobs](#7-jobs) · 8. [Calendar](#8-calendar) · [Schedule](#schedule) · [Vendors](#vendors) · [Push notifications](#push-notifications)
3. [Operational endpoints](#9-operational-endpoints-not-for-clients) · 10. [Enums](#10-enum-reference) · 11. [Error codes](#11-error-codes) · 12. [Not implemented yet](#12-documented-but-not-implemented-yet)

---

## 1. Conventions

**Base URL:** `/api/v1` (e.g. `POST /api/v1/auth/login`). Exceptions, served **without** the prefix: `/health*` and `/internal/jobs/*` (§9). Every path below is relative to `/api/v1` unless stated.

**Authentication:** `Authorization: Bearer <accessToken>` on every route marked 🔒. Tokens come from §2. Missing/invalid token → `401 UNAUTHORIZED`. Web clients may instead hold the refresh token in the `serendeva_rt` HttpOnly cookie; mobile sends it in the request body.

**Success envelope:** `{ "success": true, "data": <payload>, "meta"?: { "pagination": … } }`. `204` responses have no body. A few routes return a bare `{ "success": true }` (marked below).

**Error envelope** (HTTP status = the error's status):

```json
{
  "success": false,
  "error": {
    "code": "OUTFIT_NOT_FOUND",
    "message": "Outfit doesn't exist or not owned.",
    "timestamp": "2026-10-18T08:00:00.000Z",
    "path": "/api/v1/outfits/x"
  }
}
```

`code` is machine-readable (§11). Request validation failures are `400 VALIDATION_ERROR` with `message: "Validation failed"` and a per-field list in `error.details`: `[ { "field": "garmentIds", "message": "Array must contain at least 1 element(s)" } ]` (field paths and rule messages only; submitted values are never echoed, and enum errors list the allowed values). Unexpected failures are `500 INTERNAL_ERROR` with a generic message.

**Pagination:** list routes take `page` (1–100000, default 1) and `pageSize` (1–100, default 20), and return `meta.pagination = { page, pageSize, total, totalPages }`. A value outside those ranges is `400 VALIDATION_ERROR`. A page past the end returns an empty `data` array.

**Rate limiting:** default **100 requests / minute** per client; stricter per-route limits are listed under each endpoint. Over the limit → `429 RATE_LIMITED`. Responses carry `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.

**Strict bodies:** most request schemas reject unknown keys (`400`). Server-owned fields (owner, source, scores, status…) can never be set by a client.

**Files are never returned as keys.** Image/model fields in responses are **signed URLs** (time-limited), minted at read time. Raw storage keys, `userId`, payloads and internal job fields are never returned.

**Async work:** heavy operations (garment processing, avatar generation, try-on rendering) return `202` with a handle, and finish later. Track them with `GET /jobs/:jobId` / `GET /jobs?status=active` (§7). Finished jobs are also pushed over Socket.io (§7, _Realtime push_), but that push is only a hint.

**Retrying safely (`Idempotency-Key`):** `POST /wardrobe/garments`, `POST /avatar`, `POST /outfits` and `POST /users/me/body-metrics/detect` accept an optional `Idempotency-Key` header: a client-generated UUID (8–128 characters: letters, digits, `_ . : -`; anything else is `400 VALIDATION_ERROR`). Send the same key when you retry the same request after a timeout or a lost response. The first successful response is kept for **24 hours** and a retry gets it back with the same status and body, plus the header `Idempotent-Replayed: true`, instead of creating the thing again. Rules: the same key with a different body, photo or endpoint → `409 IDEMPOTENCY_CONFLICT`; a retry while the first request is still running → `409 IDEMPOTENCY_IN_PROGRESS` with `Retry-After: 5` (wait that long and send it again; note every retry still counts toward the route's rate limit, e.g. 5/min on `POST /avatar`, and an upload retry re-sends the file); a request that failed is not remembered, so after fixing it you can reuse the key. Keys are per user, and "the same request" means the same endpoint, body, uploaded files (and their form field names) and the same URL spelling: a different query-string order or a trailing slash counts as a different request (`409`). Without the header nothing changes. If the idempotency store (Redis) is unreachable the request is processed normally, just without the protection. Best effort, not a guarantee: if the idempotency store is briefly unavailable the request is processed normally (without protection), and a request that runs for more than 2 minutes can be overtaken by a retry. Limitation: a replayed body is the original one, so signed image URLs inside it may have expired — fetch the resource again (`GET`) for fresh ones.

**Dates:** ISO-8601 UTC strings (`2026-10-18T08:00:00.000Z`); date-only filters are `YYYY-MM-DD`.

---

## 2. Auth

Response shape for register / login / google / change-password — `AuthResponse`:

```json
{
  "user": {
    "id": "…",
    "email": "ada@example.com",
    "firstName": "Ada",
    "lastName": "Lovelace",
    "role": "CONSUMER",
    "isVerified": false
  },
  "accessToken": "<jwt>",
  "refreshToken": "<opaque>"
}
```

The same refresh token is also set as the `serendeva_rt` HttpOnly cookie. Refresh tokens rotate on every use; replaying an old one revokes the whole session family.

### `POST /auth/register`

Create a consumer account (sends a verification email). **Throttle: 5/min.** Status **201**.
Body: `email` (valid email, lower-cased) · `password` (**10–128** chars, and not a commonly used one) · `firstName` (1–80) · `lastName` (1–80). The password rule is the same for register, reset and change (see "Password rule" in `AGENTS/SECURITY.md` §2.2); sign-in is not held to the length, so an account made under the old 8-character rule still signs in.
Errors: `409 USER_EMAIL_EXISTS`, `400 PASSWORD_TOO_COMMON`, `400 VALIDATION_ERROR`.

### `POST /auth/login`

**Throttle: 5/min.** Status 200. Body: `email`, `password`. Returns `AuthResponse`.
Errors: `401 AUTH_INVALID_CREDENTIALS`, `403 ACCOUNT_SUSPENDED` (right password, but the account is suspended or was switched off without a deletion request; only said after the password checks out). A deletion-pending account is reactivated on successful login; no other inactive account is.

### `POST /auth/google`

Sign in / register with a Google ID token. **Throttle: 5/min.** Status 200. Body: `idToken` (string ≥ 20 chars). Returns `AuthResponse`.
Errors: `401 AUTH_GOOGLE_TOKEN_INVALID`, `403 ACCOUNT_SUSPENDED` (valid token, suspended or switched-off account; it is neither linked nor changed).

### `POST /auth/refresh`

Exchange a refresh token for a new pair. Status 200. Body: `refreshToken` (string ≥ 20 chars; optional if the `serendeva_rt` cookie is sent — **if both are sent the cookie wins**; neither → `401 AUTH_REFRESH_TOKEN_INVALID`). Returns `{ "accessToken", "refreshToken" }` and re-sets the cookie.
CSRF: when the cookie is present, the `Origin` header must equal the configured web origin, else `403 FORBIDDEN`.
Errors: `401 AUTH_REFRESH_TOKEN_INVALID`.

### `POST /auth/logout`

Revoke the current refresh token and clear the cookie. Status 200, body `refreshToken` (optional with cookie, same CSRF rule). Returns bare `{ "success": true }`.

### `POST /auth/verify-email`

Confirm an email address. **Throttle: 10/min.** Status 200. Body: `email`, `token` (≥ 32 chars, from the email). Returns bare `{ "success": true }`.
Errors: `401 AUTH_VERIFICATION_TOKEN_INVALID`.

### `POST /auth/resend-verification` 🔒

Re-send the verification email for the current account. **Throttle: 3/hour.** Status 200, no body. Returns bare `{ "success": true }`. This call waits for the mail provider and reports a failure: `503 EMAIL_DELIVERY_FAILED` (try again later; the earlier link keeps working until the new one is issued, then only the new one does). Already-verified accounts get 200 and no mail. Registration and `forgot-password` do **not** wait for or report mail failures (see those endpoints).

### `POST /auth/forgot-password`

Send a password reset email. **Always 200** (never reveals whether the account exists, and the answer never depends on the mail: it is sent in the background, so a provider failure is only logged). **Throttle: 5/hour.** Body: `email`. Returns bare `{ "success": true }`.

### `POST /auth/reset-password`

**Throttle: 5/hour.** Status 200. Body: `email`, `token` (≥ 32 chars), `newPassword` (10–128, not a commonly used one). Revokes **all** sessions. Returns bare `{ "success": true }`.
Errors: `401 AUTH_RESET_TOKEN_INVALID`, `400 PASSWORD_TOO_COMMON` (checked before the link is spent, so the same link still works with another password).

### `POST /auth/change-password` 🔒

Change the password of the signed-in account. **Throttle: 5/hour.** Status 200. Body: `{ "currentPassword": "…", "newPassword": "…" }` (`currentPassword` 1–128 chars; `newPassword` 10–128 and not a commonly used one, the same rule as register and reset; no other keys). Returns `AuthResponse` (the user and a **fresh** token pair) and re-sets the `serendeva_rt` cookie, so the device that asked stays signed in.
The current password is confirmed first, exactly as for `DELETE /users/me`: a wrong one is `403 REAUTH_FAILED` (a `403`, not `401`, so the app does not treat it as an expired session) and counts toward the same per-account backoff as `POST /auth/login` (after 5 wrong guesses, further tries, here and at login, wait: `429 REAUTH_RATE_LIMITED` here, `401` at login). An account with **no password** (Google-only, `hasPassword: false` on `GET /users/me`) gets the same `403 REAUTH_FAILED`. A new password equal to the current one is `400 PASSWORD_UNCHANGED` (checked before the password is confirmed, so it costs no attempt).
On success: **every refresh token of the account is revoked** (all other devices must sign in again; the one in the response is the only live session), the account's **push tokens are deleted** (as after a reset; the app must register its token again with the new session), an audit row (`PASSWORD_CHANGE`, with IP and user agent) is written and a "your password was changed" notice (no link, no secret) is emailed best-effort: a mail failure never fails the request. **Access tokens already issued, including those on other devices, stay valid until they expire (15 minutes, as for every endpoint).**
Errors: `400 VALIDATION_ERROR`, `400 PASSWORD_UNCHANGED`, `401 UNAUTHORIZED`, `403 REAUTH_FAILED`, `429 REAUTH_RATE_LIMITED` (backoff), `429 RATE_LIMITED` (the 5/hour throttle).

---

## 3. Users (profile, consent, body metrics)

Body metrics are **consumer-private**: only ever the caller's own row, never exposed to vendor/B2B routes, never logged.

### `GET /users/me` 🔒

The caller's profile.

```json
{
  "id": "…",
  "email": "…",
  "firstName": "Ada",
  "lastName": "Lovelace",
  "role": "CONSUMER",
  "isVerified": true,
  "hasPassword": true,
  "skinTone": "#c68642",
  "bodyDataConsent": false,
  "createdAt": "2026-10-18T08:00:00.000Z"
}
```

`hasPassword` is `false` for an account that signed up with Google and never set a password (it cannot use `POST /auth/change-password`); the hash itself is never returned. Errors: `404 USER_NOT_FOUND`.

### `PATCH /users/me` 🔒

Update the profile. **Throttle: 20/min.** Body (all optional): `firstName` (1–80) · `lastName` (1–80) · `skinTone` (`#RRGGBB`, or `null` to clear). Unknown keys (`role`, `email`, `isVerified`…) are **ignored**. Returns the updated profile. Errors: `404 USER_NOT_FOUND`.

### `DELETE /users/me` 🔒

Delete the account. **Throttle: 3 per 10 min.** Status **202**. Body: `{ "password": "…" }` for accounts with a password, or `{ "googleIdToken": "…" }` (a Google ID token for the linked Google account, issued within the last 5 minutes, so sign in with Google again right before calling), which is how Google-only accounts confirm and is also accepted for any account that has a Google link; at least one, no other keys. A wrong password counts toward the same per-account login backoff as `POST /auth/login`.
The account is **deactivated immediately**: every access token stops working (`401`, on every route and on the Socket.io handshake), live Socket.io connections are dropped, and every refresh token is revoked. Nothing is erased yet: the data is purged **30 days later** by the nightly `user:purge` job (03:30 UTC; the account, its R2 files, Redis keys and Google Calendar grant go; vendor analytics keep their events with the user reference removed). Once that job has started on an account, **signing in no longer brings it back** (`401`). **Logging in again (password or Google) before `purgeAt` cancels the deletion** and reactivates the account. A repeated call needs a new login (which cancels the deletion): the old tokens are refused with `401`.

```json
{
  "status": "PENDING_DELETION",
  "requestedAt": "2026-10-21T10:00:00.000Z",
  "purgeAt": "2026-11-20T10:00:00.000Z"
}
```

After a `202` the client must drop its stored tokens and show the signed-out state. Errors: `403 REAUTH_FAILED` (wrong password / Google token; a `403`, not `401`, so the app does not treat it as an expired session), `429 REAUTH_RATE_LIMITED` (too many wrong attempts on this account: wait and retry; the counter is shared with login), `400 VALIDATION_ERROR`, `404 USER_NOT_FOUND`.

### `PUT /users/me/consents/body-data` 🔒

Grant or revoke consent to collect body metrics/photos. **Throttle: 20/min.** Status 200. Body: `{ "granted": true | false }`. Returns `{ "bodyDataConsent": boolean, "grantedAt": "<ISO>" | null }`. Idempotent (re-granting keeps the original `grantedAt`). Revoking blocks further body-data writes and cancels a body scan that is still running (its photos are deleted); it does not delete existing metrics.
Errors: `404 USER_NOT_FOUND`. (An account pending deletion cannot reach this route: its tokens give `401`.)

### `PUT /users/me/body-metrics` 🔒

Create or update **manual** measurements. **Requires consent.** **Throttle: 20/min.** Status 200.
Body (≥ 1 field; omitted = unchanged, `null` = clear; a first write must contain at least one non-null value; no other keys, `source` is server-set): `height` 50–260 · `weight` 2–400 (kg) · `chest` 20–250 · `waist` 20–250 · `hips` 20–250 · `shoulderWidth` 10–100 · `armLength` 20–120 · `inseam` 20–130 · `neckCirc` 15–80 · `footLength` 10–40 · `footWidth` 4–20 (cm unless noted).
Returns `{ "id", "height", "weight", "chest", "waist", "hips", "shoulderWidth", "armLength", "inseam", "neckCirc", "footLength", "footWidth", "source": "manual", "confidence": null, "updatedAt" }` (unset fields `null`). A manual save always sets `source` back to `"manual"` (a photo scan sets it to `"photo"` with a `confidence`, see `POST .../detect`).
Errors: `403 CONSENT_REQUIRED`, `404 USER_NOT_FOUND`, `400 VALIDATION_ERROR` (also when a first write contains only `null`s).

### `GET /users/me/body-metrics` 🔒

The caller's measurements (same shape as above); no consent needed to read.
Errors: `404 BODY_METRICS_NOT_FOUND`.

### `DELETE /users/me/body-metrics` 🔒

Delete the caller's measurements. **Throttle: 20/min.** `204`, idempotent, no consent needed. A body scan still running is cancelled first, so its late result cannot bring the numbers back.

### `POST /users/me/body-metrics/detect` 🔒

Measure the body from two photos. **Requires body-data consent and a verified email.** **Throttle: 5/min.** Status **202** (the scan runs in the background; the AI worker answers in about 10-30 s). `multipart/form-data`, 10 MB per file, JPEG/PNG/WebP (re-encoded, metadata stripped):
- `frontPhoto` and `sidePhoto` (**both required**, one file each, standing straight, whole body in frame)
- `referenceObject` (**required**): `A4_PAPER` or `CREDIT_CARD`, held flat in the photo as the scale reference. No other fields.

Accepts `Idempotency-Key` (§1). A height you entered yourself with `PUT /users/me/body-metrics` (not one a previous scan produced) is sent along to improve the scale.
Returns `{ "jobId", "status": "QUEUED", "estimatedSeconds": 20 }`. Track it with `GET /jobs/:jobId` or the `job:completed` / `job:failed` push (§7); the `result` is `{ bodyMetricsId, confidence }`. When it is `COMPLETED`, `GET /users/me/body-metrics` returns the new numbers with `source: "photo"` and the `confidence`.

**What a scan changes:** the eight measured fields (`height`, `chest`, `waist`, `hips`, `shoulderWidth`, `armLength`, `inseam`, `neckCirc`) are replaced; `weight`, `footLength` and `footWidth` are never touched. A result is only stored if every number is inside the same ranges as `PUT /users/me/body-metrics` and the confidence is at least **0.5**; otherwise nothing changes and the job is `FAILED` with an error you can show (`LOW_CONFIDENCE`: retake the photos in good light; `INVALID_MEASUREMENTS`; or a worker code such as `LANDMARKS_NOT_FOUND` / `REFERENCE_OBJECT_NOT_FOUND`). A manual save made while a scan runs is overwritten by its result.

**Photos are transient:** they are stored only under a temporary folder, never referenced from any record, and deleted as soon as the job ends, whatever the outcome (the worker deletes them too, and a nightly sweep is the last resort).

**One scan at a time per user.** Withdrawing consent (`PUT .../consents/body-data`) or `DELETE /users/me/body-metrics` **cancels** a scan in flight (its job ends `FAILED` / `ATTEMPT_ABORTED`, its photos are deleted and a late result is ignored). A scan that never gets an answer is failed `TIMED_OUT` (after 15 min running or 60 min waiting) the next time you start one, so you can always scan again.
Errors: `403 CONSENT_REQUIRED` · `403 EMAIL_NOT_VERIFIED` · `400 VALIDATION_ERROR` (a missing photo, a missing or unknown `referenceObject`, an unknown field) · `400 FILE_INVALID_TYPE` / `413 FILE_TOO_LARGE` (a photo that is not a usable image; nothing is kept and you can retry) · `409 JOB_ALREADY_ACTIVE` (a scan is already running) · `409 SCAN_CANCELLED` (consent was withdrawn, or the metrics deleted, while this request was still uploading; nothing was kept, start again if wanted) · `409 IDEMPOTENCY_*`.

### `POST /users/me/data-export` 🔒

Start an export of **your own data** ("download my data"). **Throttle: 5 per 10 min.** Status **202**; no body. The export is built in the background (a `user:export` job on the platform queue), so poll `GET /users/me/data-export` for the link. **Limits:** one export at a time (`409 EXPORT_ALREADY_RUNNING`) and **3 per rolling 24 hours** (`429 RATE_LIMIT_EXCEEDED`); an export that failed on our side does not count. An export still `PENDING` after 15 minutes is failed (`TIMED_OUT`) the next time you call `POST` or `GET`, so you can always ask again. Returns the new export (same shape as `GET`, `status: "PENDING"`).
Errors: `409 EXPORT_ALREADY_RUNNING` · `429 RATE_LIMIT_EXCEEDED`.

### `GET /users/me/data-export` 🔒

Your newest export.

```json
{
  "id": "…",
  "status": "READY",
  "requestedAt": "2026-10-23T08:00:00.000Z",
  "readyAt": "2026-10-23T08:00:04.000Z",
  "expiresAt": "2026-10-30T08:00:04.000Z",
  "downloadUrl": "https://…/tmp/exports/…/….json?X-Amz-Expires=3600&…"
}
```

`status` is `PENDING` (being built), `READY` (`downloadUrl` is a signed link to the JSON file, **valid for 1 hour**; call `GET` again for a fresh one), `FAILED` (ask again) or `EXPIRED` (the file is deleted 7 days after it was made). `readyAt`, `expiresAt` and `downloadUrl` are `null` when they do not apply. The storage key never appears in a response. Errors: `404 EXPORT_NOT_FOUND` (nothing was ever requested).

**The file** (`exportVersion: 1`, UTF-8 JSON): `generatedAt`, `truncated` (sections cut at 20,000 rows; empty for every real account), then your `user` (profile, no password hash; linked sign-in providers by name), `consents`, `bodyMetrics` (your own values, `null` if none), `preferences`, `avatar` (status and model keys), `garments` (attributes, `wearCount`, `lastWornAt`, measurements, 3D keys), `outfits` with their items, `outfitHistory`, `outfitSchedules`, `calendarEvents`, `calendarConnection` (provider and dates only), `authEvents` (kind and times only), `operatorEvents` (what an operator did to the account: suspend, lift, erasure request, export, each with its reason and date, never the operator, #315) and `processingJobs` (type, status and times only). **Never in it:** password hash, refresh or push tokens, Google tokens, IP addresses or user agents, job payloads and results, other accounts' data, and body photos (those are transient and never stored). **Images are listed as storage keys** (`originalImageKey`, `processedImageKey`, `thumbnailKey`, `meshKey`...), not links: a link inside a stored file would outlive its hour. Fetch the pictures from the wardrobe endpoints, which sign them on request.
Cancelling is not needed: the file disappears by itself, and deleting the account removes it (and the record) when the account is purged.

### `GET /users/me/preferences` 🔒

The caller's style preferences, which the daily outfit suggestions are built from. Always `200`, never `404`: a user who has set nothing gets empty lists.

```json
{ "preferredStyles": ["SMART_CASUAL", "SPORTY"], "dislikedColors": ["#FF0000"], "updatedAt": "2026-10-23T08:00:00.000Z" }
```

`preferredStyles` are `GarmentStyle` values (`CASUAL` · `FORMAL` · `SMART_CASUAL` · `SPORTY` · `TRADITIONAL` · `STREETWEAR` · `BOHEMIAN` · `VINTAGE`) in the order the user ranked them; `dislikedColors` are upper-case `#RRGGBB`; `updatedAt` is when either list was last saved, `null` while nothing is stored. Private to the caller: never returned by vendor or analytics routes.

### `PUT /users/me/preferences` 🔒

Save style preferences. **Throttle: 20/min.** Status 200. A partial replace: a list that is **sent replaces the stored list wholesale** (it is not merged), a list that is **left out stays as it is**, and **an empty list clears it**. All changes are saved together or not at all. Returns the stored state (same shape as `GET`).
Body (≥ 1 key; no other keys): `preferredStyles` — up to 8 distinct `GarmentStyle` values · `dislikedColors` — up to 12 distinct `#RRGGBB` colours (any case accepted, stored upper-case; `#ff0000` and `#FF0000` count as the same colour). **Duplicates are rejected, not silently merged.**
Errors: `400 VALIDATION_ERROR` (empty body, unknown key, unknown style, bad hex, duplicate, too many entries).
A change takes effect on the next daily suggestions request: if today's finished run was built from different preferences, `GET /outfits/suggestions/daily` starts a new run (`202`) instead of serving it.

---

## 4. Wardrobe

`GarmentResponse`:

```json
{ "id": "…", "name": "White shirt" | null, "category": "TOP" | null, "style": "CASUAL" | null, "primaryColor": "#4A90D9" | null,
  "processedImageUrl": "https://…" | null, "thumbnailUrl": "https://…" | null,
  "wearCount": 0, "lastWornAt": null, "isFavorite": false, "status": "READY" }
```

`status`: `UPLOADING → PROCESSING → READY | FAILED`. Category/style/colour are filled by the AI worker once `READY`. Limit: 500 garments per user.

### `GET /wardrobe/garments` 🔒

List the caller's garments. Query: `category` · `style` · `season` (one value) · `isFavorite` (`true|false|1|0`) · `search` · `sort` (`createdAt` default | `lastWornAt` | `wearCount` | `name`) · `order` (`desc` default | `asc`) · `page` · `pageSize` (max 100). Returns `GarmentResponse[]` + `meta.pagination`.

- **`search`**: a case-insensitive substring of the garment's name. The term is trimmed and must be 1–60 characters afterwards; an empty or whitespace-only term, a longer one, one with a NUL byte, or a repeated `search` parameter is `400 VALIDATION_ERROR` (it is not silently ignored, so a cleared search box should leave the parameter out). `%`, `_` and `\` match as themselves, not as wildcards. Garments without a name never match. It combines with the other filters, and `meta.pagination.total` counts matches only.
- **`sort`**: rows that tie on the sort key are ordered by garment `id`, so paging through a sorted list never repeats or skips a garment. `lastWornAt` treats a never-worn garment as the oldest: they come **first** with `order=asc` and **last** with `order=desc`. `name` always puts unnamed garments last, and otherwise follows the database's text ordering (so do not rely on it to be strictly case-insensitive). An unknown `sort` is `400 VALIDATION_ERROR`.

### `POST /wardrobe/garments` 🔒

Upload a garment photo for AI processing. **Throttle: 10/min.** `multipart/form-data`, status **202**.
Fields: `image` (**required** file, max 10 MB; content-sniffed, re-encoded, EXIF stripped) · `name` (1–120) · `category` · `style` · `season` (one value, or the field repeated for several) · `isFavorite`.
Returns the new `GarmentResponse` (`status` `PROCESSING`); processing finishes asynchronously (poll `GET /wardrobe/garments/:id` or the job). Accepts `Idempotency-Key` (§1).
Errors: `400` (missing image) · `413 FILE_TOO_LARGE` · `400 FILE_INVALID_TYPE` (a rejected file leaves no garment behind and does not count toward the limit) · `400 GARMENT_LIMIT_EXCEEDED` · `429 JOB_QUEUE_LIMIT` (5 garments already processing).

### `GET /wardrobe/garments/:id` 🔒

One garment. Errors: `404 GARMENT_NOT_FOUND` (also for another user's id).

### `PATCH /wardrobe/garments/:id` 🔒

Update. Body (all optional): `name` · `category` · `style` · `season[]` · `isFavorite`. Returns the garment. Errors: `404 GARMENT_NOT_FOUND`.

### `DELETE /wardrobe/garments/:id` 🔒

Delete a garment (its stored images are removed first). `204`. Any outfit items using it are removed; the outfit remains. Errors: `404 GARMENT_NOT_FOUND`.

### `GET /wardrobe/garments/:id/3d` 🔒

3D asset URLs — currently always `{ "meshUrl": null, "thumbnailUrl": null, "available": false }` (3D garment generation is not built). Errors: `404 GARMENT_NOT_FOUND`.

### `GET /wardrobe/stats` 🔒

`{ "totalCount": 12, "byCategory": { "TOP": 5, "UNCATEGORIZED": 1 }, "mostWorn": GarmentResponse[] (up to 10) }`.

### `GET /wardrobe/analysis` 🔒

Closet insights computed from the caller's own garments (no AI). **Throttle: 30/min.**

```json
{ "totalCount": 12, "readyCount": 10, "favoriteCount": 3,
  "wornLast30Days": 6, "neverWornCount": 2, "unwornForDays30": 4,
  "byCategory": { "TOP": 5, "BOTTOM": 3, "UNCATEGORIZED": 2 },
  "byStyle": { "CASUAL": 7, "FORMAL": 1, "UNSTYLED": 2 },
  "mostWorn": GarmentResponse[] (up to 5), "forgotten": GarmentResponse[] (up to 10) }
```

Only `totalCount` includes garments that are still `UPLOADING`/`PROCESSING` or `FAILED`; every other figure and both lists cover `READY` garments only.

- `wornLast30Days`: `READY` garments whose `lastWornAt` is within the last 30 days (a garment last worn exactly 30 days ago still counts). `unwornForDays30` is the rest (older, or never worn), so `wornLast30Days + unwornForDays30 = readyCount`. `neverWornCount`: `wearCount` is 0.
- `byCategory` / `byStyle` list only the values that occur; a `READY` garment the AI has not classified is counted under `UNCATEGORIZED` / `UNSTYLED`.
- `mostWorn`: garments with `wearCount` > 0, most worn first, then most recently worn, then `id`.
- `forgotten`: garments never worn or not worn for 30 days or more. Never-worn first (oldest upload first), then the longest-unworn.
- Garments carry signed image URLs like every `GarmentResponse`. An empty closet answers zeros, `{}` and `[]`.

---

## 5. Avatar & try-on

`AvatarResponse`: `{ "id", "status": "PENDING|GENERATING|READY|FAILED", "meshUrl": "https://…" | null, "thumbnailUrl": "https://…" | null, "polyCount": 15000 | null, "processedAt": "<ISO>" | null }`. One avatar per user.

### `POST /avatar` 🔒

Create or regenerate the avatar. **Throttle: 5/min.** `multipart/form-data`, status **202**. **Requires body-data consent** (`PUT /users/me/consents/body-data`), with or without photos, because the no-photo path builds the avatar from your saved body metrics. The consent check runs before the upload is read: without it nothing is parsed, stored or queued.
Fields (optional): `frontPhoto`, `sidePhoto` (images, max 10 MB each; `sidePhoto` requires `frontPhoto`) and `heightCm` (text field, 50 to 250, centimetres). **With a photo, a height is required**: the request's `heightCm`, else the height saved in the body metrics; with neither, `400 AVATAR_HEIGHT_REQUIRED`, before anything is made. It is sent to the worker as `declaredHeightCm` (contract 1.3.0). With **no photos**, the avatar is built from the caller's saved body metrics. Body photos are transient: the worker deletes them after processing, and the API deletes the job's photo folder as soon as the job ends, whatever the outcome.
Returns `AvatarResponse` with `status: "GENERATING"`. Accepts `Idempotency-Key` (§1).

**A failed attempt does not destroy what you have.** If a regeneration fails (rejected photo, queue error, or the worker reports failure), an avatar that already had a model goes back to `READY` with its previous model and the failure is recorded on the job (`GET /jobs/:jobId`); only a first-ever attempt ends `FAILED`. When the failure happens inside the API (rejected photo, queue error) the attempt's job is closed with `ATTEMPT_ABORTED` and removed from the queue, and the uploaded photos are deleted, so nothing lingers in `GET /jobs?status=active`; when the worker reports the failure, the job carries the worker's own error code. A restored avatar invalidates cached try-on renders (they are re-rendered once), because a failed worker run may have partly overwritten the shared model file.
Errors: `403 CONSENT_REQUIRED` (consent not granted, or revoked) · `400 AVATAR_HEIGHT_REQUIRED` (photos with no height anywhere) · `400` (`heightCm` out of range or not a number, no photos and no body metrics on file, or `sidePhoto` without `frontPhoto`), `409 AVATAR_NOT_READY` (a generation is already in progress), `413 FILE_TOO_LARGE`, `400 FILE_INVALID_TYPE`.

### `GET /avatar` 🔒

Current avatar (status + signed URLs). Errors: `404 AVATAR_NOT_FOUND`.

### `DELETE /avatar` 🔒

Delete the avatar and its stored files. `204`. Errors: `404 AVATAR_NOT_FOUND`.

### `POST /avatar/try-on` 🔒

Render the avatar wearing one of the caller's outfits. **Throttle: 20/min.** **Server setting:** only works when `TRY_ON_ENABLED=true` (default off, because no worker renders try-on pictures yet); otherwise the first thing it does is answer `503 TRY_ON_UNAVAILABLE`, for every account, before it looks anything up or creates a job.
Body: `outfitId` (**required**) · `output` (`PREVIEW|SCENE|BOTH`, default `BOTH`) · `pose` (`FRONT_STANDING|THREE_QUARTER_STANDING`, default `FRONT_STANDING`). No other keys.

- **200** — a cached render that provably matches the current avatar, outfit contents and options:
  `{ "avatarId", "outfitId", "previewUrl": "https://…", "sceneUrl": "https://…" | null, "thumbnailUrl": "https://…" | null, "cached": true }`
- **202** — a render was queued: `{ "jobId": "…", "status": "QUEUED", "estimatedSeconds": 30 }`. Track via `GET /jobs/:jobId`; when `COMPLETED` its `result` carries the signed URLs.

Only garments that are the caller's, `READY` and have a processed image are rendered; the rest are skipped.
Errors: `503 TRY_ON_UNAVAILABLE` (the setting above is off; no job is made) · `404 AVATAR_NOT_FOUND` · `409 AVATAR_NOT_READY` (generating/failed/no model) · `404 OUTFIT_NOT_FOUND` · `409 OUTFIT_NOT_READY` (nothing renderable) · `409 JOB_ALREADY_ACTIVE` (this outfit is already rendering) · `429 JOB_QUEUE_LIMIT` (3 renders already running) · `503 SERVICE_UNAVAILABLE` (persistent contention — retry shortly).

---

## 6. Outfits

`OutfitResponse`:

```json
{ "id": "…", "name": "Date night" | null, "occasion": "DATE" | null, "source": "WARDROBE", "matchScore": null,
  "isSaved": true, "isGenerated": false, "previewUrl": null, "createdAt": "<ISO>",
  "reasoning": null, "modelVersion": null,
  "items": [ { "id": "…", "category": "TOP", "catalogItemId": null,
               "garment": { "id": "…", "name": "White shirt" | null, "status": "READY", "thumbnailUrl": "https://…" | null, "processedImageUrl": "https://…" | null } } ] }
```

`reasoning` / `modelVersion` are set only on AI-suggested outfits (`isGenerated: true`), otherwise `null`. Items are in creation order. A vendor-catalog item (future) has `garment: null` and a `catalogItemId`. An outfit whose garments were all deleted still exists with `items: []`.

### `POST /outfits` 🔒

Create an outfit from the caller's wardrobe garments. **Throttle: 20/min.** Status **201**.
Body: `garmentIds` (**required**, 1–12 unique ids, order kept) · `name` (1–80 visible chars, trimmed) · `occasion`. No other keys (source/owner/score are server-set; the outfit is saved, `source: WARDROBE`). About 500 outfits per user. Accepts `Idempotency-Key` (§1).
Errors: `404 GARMENT_NOT_FOUND` (any id missing **or not yours** — identical error) · `409 GARMENT_NOT_READY` · `400 OUTFIT_LIMIT_EXCEEDED` · `400 VALIDATION_ERROR`.

### `GET /outfits` 🔒

List the caller's outfits, newest first. Query: `occasion` · `isSaved` (`true|false|1|0`) · `page` · `pageSize`. Returns `OutfitResponse[]` + `meta.pagination`.

### `GET /outfits/suggestions/daily` 🔒

Today's outfit suggestions built from the caller's own closet. **Throttle: 20/min.** Suggestions are produced asynchronously by the AI worker, so this answers one of two ways:

- **`200`** with `OutfitResponse[]` (best match first) when today's run has finished. The list can be empty (nothing suitable, or no processed garments yet); an empty answer is final for the day, not retried on every call. Suggestions are saved outfits-in-waiting: `isGenerated: true`, `isSaved: false`, with `reasoning`.
- **`202`** with `{ "jobId" }` when a run was started or is already in flight (only one runs at a time). Track it with `GET /jobs/:jobId`; you are also pushed `job:completed` and `outfit:suggested` over Socket.io (§7), then call this endpoint again for the `200`.

Query: `refresh=true|false` — skip today's finished run and start a new one (still reuses a run already in flight; counts toward the daily limit). No other parameters (`400 VALIDATION_ERROR`).
A run for one of your calendar events (`POST /outfits/suggestions/event`) counts as the run in flight: the request is then refused with `409 JOB_ALREADY_ACTIVE`.
"Today" is the UTC day. **Limits:** 20 runs per user per day (failed and empty runs count; a run that could not be queued does not); then `429 RATE_LIMIT_EXCEEDED`. A run stuck for more than 10 minutes is failed (`TIMED_OUT`) the next time you call. Changing your style preferences (`PUT /users/me/preferences`) starts a new run on the next call (it counts toward the daily limit; if the limit is already spent you are served the earlier set instead of an error). Known limitation: changing the closet mid-day does not change today's suggestions until midnight UTC or `?refresh=true`. The AI is only given skin tone, style/colour preferences, garment attributes and what you wore in the last 14 days — never body measurements, photos or storage keys.

### `POST /outfits/suggestions/event` 🔒

Outfit suggestions for one of the caller's calendar events, from their own closet. **Throttle: 20/min.** Body: `{ "calendarEventId": string, "refresh"?: boolean }` (nothing else; `400 VALIDATION_ERROR`). Answers like the daily suggestions: **`200`** with `OutfitResponse[]` (best match first, `isGenerated: true`, `isSaved: false`, with `reasoning`; possibly empty) when a finished set exists, or **`202`** with `{ "jobId" }` when a run was started or is already in flight for this event. Track it with `GET /jobs/:jobId`; you are also pushed `job:completed` and `outfit:suggested` (§7), then call this endpoint again for the `200`.

The worker is told the event's date (in the event's own timezone), its `occasion`, and, when the event has a latitude and longitude, the forecast for its start. The forecast comes from MET Norway Locationforecast through the platform; it never fails the request: with no place on the event, an event that is past or more than about nine days away, weather switched off on the server, or any trouble reaching MET Norway, the run goes ahead without weather. Suggestions are not planned outfits: nothing is added to the schedule (use `POST /schedule`).

A finished set is kept for the event until the event is edited, the style preferences change, or `refresh=true`. A new run counts toward the same 20 runs per user per day as the daily suggestions; when they are spent and an out-of-date set exists, that set is served instead of an error. A user has one active run at a time, whatever it is for: while the daily suggestions or another event are being chosen this answers `409 JOB_ALREADY_ACTIVE`, and the same applies to the daily route the other way round. Weather data from MET Norway ([NLOD 2.0 / CC BY 4.0](https://api.met.no/doc/License)): credit "Data from MET Norway" wherever the forecast is shown to the user.
Errors: `404 CALENDAR_EVENT_NOT_FOUND` (also for another user's event) · `409 JOB_ALREADY_ACTIVE` · `429 RATE_LIMIT_EXCEEDED` · `400 VALIDATION_ERROR`.

### `GET /outfits/:id` 🔒

One outfit. Errors: `404 OUTFIT_NOT_FOUND` (also for another user's id).

### `POST /outfits/:id/save` 🔒

Keep an outfit (typically an AI suggestion): sets `isSaved: true`. **Throttle: 20/min.** Idempotent — saving an already saved outfit changes nothing, and is answered even when you are over the allowance. Keeping a suggestion uses up the same ~500-outfit allowance as `POST /outfits` (unsaved suggestions do not count). Returns the `OutfitResponse` (`200`). Errors: `404 OUTFIT_NOT_FOUND` (also for another user's id) · `400 OUTFIT_LIMIT_EXCEEDED` (the allowance is used up: delete an outfit first).

### `POST /outfits/:id/wear` 🔒

Mark an outfit as worn today. **Throttle: 20/min.** Optional JSON body: `rating` (whole number 1–5) · `notes` (1–500 chars, trimmed); no other keys (`400 VALIDATION_ERROR`). Records one wear-history entry and adds one to `wearCount` (and sets `lastWornAt`) on each of the outfit's own garments — this is what the recommender uses to avoid repeating outfits.

- **`201`** with the new entry `{ id, outfitId, wornAt, rating, notes }`.
- **`200`** with the **existing** entry when the outfit was already marked as worn on the same UTC day. Nothing is counted twice (a double tap, a retry or a second device is safe); a repeat's `rating`/`notes` are ignored, the first entry stands. Wearing a _different_ outfit, or the same one on another day, is a separate wear.
  Errors: `404 OUTFIT_NOT_FOUND` (also for another user's id).

### `DELETE /outfits/:id` 🔒

Delete an outfit and its cached try-on renders. **Throttle: 20/min.** `204`. Also removes its scheduled/worn history. Errors: `404 OUTFIT_NOT_FOUND`.

---

## 7. Jobs

`JobResponse`:

```json
{ "id": "…", "type": "avatar:render-try-on", "status": "QUEUED|PROCESSING|COMPLETED|FAILED", "progress": 0,
  "entityId": "…" | null, "entityType": "outfit" | null,
  "result": { … } | null, "error": { "code": "…", "message": "…" } | null,
  "queuedAt": "<ISO>", "startedAt": "<ISO>" | null, "completedAt": "<ISO>" | null }
```

- `progress` is coarse: `100` once finished, otherwise `0`.
- `result` (only when `COMPLETED`) is a safe projection per type: `garment:process` → `{ garmentId, category, primaryColor }` · `avatar:generate` → `{ avatarId }` · `avatar:render-try-on` → `{ avatarId, outfitId, previewUrl, sceneUrl, thumbnailUrl }` · `outfit:recommend` → `{ outfitIds }` (ids of the stored suggestions; possibly empty) · `body:measure` → `{ bodyMetricsId, confidence }` (never the measurements: read those with `GET /users/me/body-metrics`). Other job types return `null`. The try-on URLs in a job result are only good while that render is the current one: a superseded render's files are deleted a day after it is replaced, so read the current render from `POST /avatar/try-on` (200, cached), not from an old job.
- `error` (only when `FAILED`): platform failures (`WORKER_FAILED`, `TIMED_OUT`, `ENQUEUE_FAILED`, `ATTEMPT_ABORTED`, and `RESULT_KEYS_INVALID` / `RESULT_ASSET_MISSING` when the API refuses a worker result whose files are not the job's own or were never left for it; and, for a rejected `body:measure` result, `LOW_CONFIDENCE`, `INVALID_MEASUREMENTS`, `INVALID_RESULT`, `CONSENT_REVOKED`) have a fixed message written by us; worker domain codes (e.g. `LANDMARKS_NOT_FOUND`) carry a user-facing message; anything else — including a missing or malformed code, reported as `UNKNOWN` — gets a generic message.

### `GET /jobs` 🔒

The caller's jobs, newest first. Query: `status` = `active` (QUEUED + PROCESSING) | `QUEUED` | `PROCESSING` | `COMPLETED` | `FAILED` · `type` (e.g. `garment:process`, `body:measure`, `avatar:generate`, `avatar:render-try-on`) · `page` · `pageSize`. Use `?status=active` to reconcile after reconnecting.

### `GET /jobs/:jobId` 🔒

One job. Errors: `404 JOB_NOT_FOUND` (identical for another user's, unknown and malformed ids).

### Realtime push (Socket.io)

Not an HTTP route. Full contract: `AGENTS/CONTRACTS_AND_EVENTS.md` §5.

**Connect:** to the API server root with Socket.io (path `/socket.io`, **WebSocket transport only**), passing the access token in the handshake: `io(url, { transports: ['websocket'], auth: { token: accessToken } })`. Never put the token in the URL. Refused handshakes surface as `connect_error` with `message: "Unauthorized"` and `data.code: 4401` — refresh the access token and retry.

**Server → client events** (the client sends none):

| Event           | Payload                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| `job:completed` | `{ jobId, type, entityId, result }` — `result` is the same safe projection as `JobResponse.result`    |
| `job:failed`    | `{ jobId, type, entityId, error: { code, message } }` — same sanitized `error` as `JobResponse.error` |

`outfit:suggested` — `{ outfitIds, requestType }` — is also pushed (right after `job:completed`) when a daily suggestions run stored at least one outfit; then call `GET /outfits/suggestions/daily`. `job:progress` and `notification` payloads are defined but nothing emits them yet.

**Constraints**

- Events go only to the owning user's sockets; at most **5 sockets per user**. A 6th drops the oldest, which first receives `connection:evicted` (no payload) — **do not auto-reconnect** after that event, or the user's tabs will evict each other in a loop.
- The server **disconnects a socket when its access token expires**; reconnect with a fresh token (clients do not auto-reconnect after a server-initiated disconnect).
- **No replay.** After every (re)connect, call `GET /jobs?status=active`.
- Messages sent by the client are ignored; over 1 KB the connection is dropped.

---

## 8. Calendar

`CalendarEvent`:

```json
{ "id": "…", "title": "Wedding", "description": null, "startAt": "2026-11-08T04:30:00.000Z", "endAt": null, "isAllDay": false,
  "location": "Colombo" | null, "latitude": null, "longitude": null, "isIndoor": null,
  "occasion": "WEDDING" | null, "dressCode": "Formal" | null, "timezone": "Asia/Colombo" | null,
  "source": "APP" | "GOOGLE", "createdAt": "<ISO>", "updatedAt": "<ISO>" }
```

Events with `source: "GOOGLE"` are owned by Google: only `occasion`, `dressCode`, `isIndoor`, `latitude`, `longitude` can be changed here; other edits return `409 CALENDAR_EVENT_READ_ONLY`.

### `GET /calendar/events` 🔒

Query: `from`, `to` (`YYYY-MM-DD`, `to` ≥ `from`) · `timezone` (IANA, how `from`/`to` are read; default UTC) · `page` · `pageSize`. **Without `from`, the list starts at the current time** (past events are left out); without `to` there is no end. Events still running at the start of the window are included. Sorted soonest first. Returns `CalendarEvent[]` + `meta.pagination`.

### `POST /calendar/events` 🔒

Create. Body: `title` (**required**, 1–120) · `startAt` (**required**, ISO datetime with offset) · `endAt` (not before `startAt`) · `description` (≤ 1000) · `isAllDay` · `location` (≤ 255) · `latitude`/`longitude` (**both or neither**, −90..90 / −180..180) · `isIndoor` · `occasion` · `dressCode` (≤ 120) · `timezone` (IANA). Returns the event (status 201).

### `GET /calendar/events/:id` 🔒

One event. Errors: `404 CALENDAR_EVENT_NOT_FOUND`.

### `PATCH /calendar/events/:id` 🔒

Partial update (same fields as create, all optional). Errors: `404 CALENDAR_EVENT_NOT_FOUND`, `409 CALENDAR_EVENT_READ_ONLY`, `400` if a one-sided edit would put the stored `endAt` before `startAt`.

### `DELETE /calendar/events/:id` 🔒

`204`. Errors: `404 CALENDAR_EVENT_NOT_FOUND`, `409 CALENDAR_EVENT_READ_ONLY` (Google-synced events cannot be deleted here). The outfit planned for the event (see _Schedule_) is deleted with it; the day's own planned outfit stays.

### `GET /calendar/events/:id/outfits` 🔒

Outfits planned for the event. Query: `page`, `pageSize`. Each row: `{ "scheduleId", "date": "YYYY-MM-DD", "notes": string | null, "outfit": { "id", "name", "occasion", "matchScore", "previewUrl" } }`. Errors: `404 CALENDAR_EVENT_NOT_FOUND`.

### `GET /calendar/sync/google` 🔒

Google Calendar connection status: `{ "connected": boolean, "provider": string | null, "lastSyncedAt": "<ISO>" | null }` (never contains tokens).

### `POST /calendar/sync/google` 🔒

Sync now, or start the connection. **Throttle: 10/min.** Status 200. Returns either
`{ "status": "AUTHORIZATION_REQUIRED", "authorizationUrl": "https://accounts.google.com/…" }` (open it in a browser) or
`{ "status": "SYNCED", "imported": 3, "updated": 1, "removed": 0, "lastSyncedAt": "<ISO>" }`.
Errors: `502 CALENDAR_SYNC_FAILED`, `503 SERVICE_UNAVAILABLE` (Google sync not configured on the server).

### `DELETE /calendar/sync/google` 🔒

Disconnect Google Calendar (revokes the grant, removes imported events and the outfits planned for them). `204`.

### `GET /calendar/sync/google/callback`

OAuth redirect target loaded by the user's **browser** (no bearer token; the signed `state` authenticates it). **Throttle: 10/min.** Query: `code`, `state`, `error`. Responds **302** redirecting back to the app (default `serendeva://calendar/google`). Not called by API clients.

---

## Schedule

Plan which outfit to wear. An entry sits in a **slot**: the day's _general_ slot (no event) or one calendar **event's** slot, and a slot holds **one** outfit, so a day can have one general outfit plus one per event. Per-user only. `ScheduleEntry`, the same row as `GET /calendar/events/:id/outfits` plus `calendarEventId`:

```json
{ "scheduleId": "…", "date": "2026-11-08", "notes": "Brunch" | null, "calendarEventId": "…" | null,
  "outfit": { "id": "…", "name": "Navy suit" | null, "occasion": "WEDDING" | null, "matchScore": null, "previewUrl": "https://…" | null } }
```

`previewUrl` is a signed URL minted at read time. `date` is a calendar day, not an instant.

### `POST /schedule` 🔒

**Throttle: 30/min.** Body (unknown keys are `400`): `outfitId` (**required**, the caller's outfit) · `date` (**required**, `YYYY-MM-DD`, a real date: `2026-02-30` is `400`) · `calendarEventId` (the caller's event; omit or `null` for the day's general outfit) · `notes` (1–500).

With an event, `date` must be one of the event's days **read in the event's own timezone** (UTC when it has none). An event with no end covers its start day; an end that falls exactly on midnight does not reach the next day (Google all-day events end at the midnight after their last day, so they cover exactly their days).

Status **201** with the `ScheduleEntry` when planned. Status **200** with the **existing** entry when the very same outfit is already planned for the same slot and date (a retry or double tap; the stored notes are kept), so no `Idempotency-Key` is needed. Errors: `404 OUTFIT_NOT_FOUND`, `404 CALENDAR_EVENT_NOT_FOUND` (someone else's and unknown ids look the same), `400 SCHEDULE_DATE_OUTSIDE_EVENT`, `409 SCHEDULE_SLOT_TAKEN` (another outfit already holds the day or the event, or the same outfit is planned for another day of that event; remove the entry first), `409 SCHEDULE_LIMIT_EXCEEDED` (400 entries dated today (UTC) or later; a soft cap), `400 VALIDATION_ERROR`. Two simultaneous requests for one slot: exactly one is created.

### `GET /schedule` 🔒

Query: `from` and `to` (**both required**, `YYYY-MM-DD`, inclusive, `to` ≥ `from`, at most **92 days** counting both ends, else `400 VALIDATION_ERROR`) · `page` · `pageSize`. Sorted oldest day first, then in the order planned. Returns `ScheduleEntry[]` + `meta.pagination`.

### `DELETE /schedule/:id` 🔒

**Throttle: 30/min.** Remove one of the caller's entries. `204`. Errors: `404 SCHEDULE_NOT_FOUND` (someone else's and unknown ids look the same). Deleting an outfit removes its entries; deleting a calendar event removes the event's entry.

---

## Vendors

B2B vendor accounts. The signed-in user registers a vendor and becomes its admin; the vendor manages its own catalog (below); analytics is below; size charts are not built yet (§12). Only the vendor's own profile is ever returned: no user id, no email of a member, no body measurement, and never the API key or its hash.

```json
{ "id": "…", "name": "Atelier Nine", "slug": "atelier-nine", "logoUrl": null, "websiteUrl": "https://atelier.example/" | null,
  "contactEmail": "hello@atelier.example", "isVerified": false, "isActive": true }
```

`isVerified` is set by an administrator later (not built); a new vendor starts `false`. `slug` comes from the name (lower-case ASCII); when it is taken, a short random suffix is added.

### `POST /vendors/register` 🔒

**Throttle: 5/hour.** Needs a **verified email** (`403 EMAIL_NOT_VERIFIED`). Body (unknown keys are `400`, so a client cannot set `isVerified`, `vendorId` or a key): `name` (**required**, 2–120) · `contactEmail` (**required**, a valid address, stored lower-case) · `websiteUrl` (optional, `https` only, no credentials in the link). Status **201** with the vendor.

One transaction creates the vendor, makes the caller its `VENDOR_ADMIN` member and changes the account's role to `VENDOR_ADMIN`. The role is read from the account on every request, so the **same access token** reaches the vendor routes at once. Errors: `409 VENDOR_ALREADY_REGISTERED` (the caller already belongs to a vendor, or is not a plain consumer account; two parallel calls from one account get one `201` and one `409`) · `400 VALIDATION_ERROR`.

### `GET /vendors/me` 🔒

Roles `VENDOR_MEMBER` and `VENDOR_ADMIN` (any other role is `403 FORBIDDEN`). The caller's own vendor: `id`, `name`, `slug`, `logoUrl`, `websiteUrl`, `contactEmail`, `isVerified`, `isActive` and `apiKeyCreatedAt` (when the current API key was made, an ISO instant, or `null` when the vendor has no key; the key and its hash are never returned). Errors: `404 VENDOR_NOT_FOUND` (a vendor role with no vendor behind it).

### `POST /vendors/me/api-keys` 🔒

**Throttle: 5/hour.** Role `VENDOR_ADMIN` only (`403 FORBIDDEN` for a member or a consumer). No body. Status **201**: `{ "apiKey": "srd_…", "createdAt": "<ISO instant>" }`, with `Cache-Control: no-store`.

The key is 256 random bits behind the `srd_` prefix, **shown in this response only**: the database keeps a SHA-256 hash, so it cannot be shown again. A vendor has one key: a new call **replaces the previous key, which stops working at once**. `createdAt` is the instant `GET /vendors/me` then shows as `apiKeyCreatedAt`. Only `GET /vendor-api/analytics` accepts the key so far (the FIM-facing routes are not built). Errors: `403 VENDOR_INACTIVE` (the vendor is deactivated; the stored key is left as it was) · `404 VENDOR_NOT_FOUND`.

### `DELETE /vendors/me/api-keys` 🔒

**Throttle: 5/hour.** Role `VENDOR_ADMIN` only (`403 FORBIDDEN` for a member or a consumer). No body. Status **204**. Revokes the vendor's key: it stops working at once, and `GET /vendors/me` then shows `apiKeyCreatedAt: null`. **Idempotent** (no key is still `204`). Allowed for a **deactivated** vendor too, so a leaked key can always be stopped. Errors: `404 VENDOR_NOT_FOUND`.

### Catalog

Roles `VENDOR_MEMBER` and `VENDOR_ADMIN` on every route (any other role is `403 FORBIDDEN`). Every route works on the **caller's own vendor**: another vendor's item answers `404 CATALOG_ITEM_NOT_FOUND`, like a missing one. Writes (`POST`, `PUT`, `PATCH`, `DELETE`) are **throttled 30/min** and refused with `403 VENDOR_INACTIVE` for a deactivated vendor; reads still work. No vendor behind the role → `404 VENDOR_NOT_FOUND`.

**Item fields** (`createCatalogItemSchema`; unknown keys are `400`, so a client cannot set `vendorId`): `name` (**required**, 1–200) · `description` (≤ 2000) · `category` (**required**, a garment category) · `style` · `price` (**required**, decimal string such as `"49.90"`) · `currency` (ISO 4217, default `USD`) · `productUrl` (**required**, `https` only) · `primaryColor` (≤ 32) · `availableSizes` (repeat the field; ≤ 20, each ≤ 16, duplicates dropped) · `inStock` (default `true`) · `estimatedDeliveryDays` (1–365) · `generate3d` (accepted, not acted on until `catalog:process` exists).

**Response** (one item):

```json
{ "id": "cat_1", "name": "Linen shirt", "description": null, "category": "TOP", "style": null,
  "price": "49.90", "currency": "USD", "productUrl": "https://shop.example/linen",
  "imageUrl": "<signed URL, 1 h>", "thumbnailUrl": null, "primaryColor": null,
  "availableSizes": ["S", "M"], "inStock": true, "estimatedDeliveryDays": null,
  "isActive": true, "has3dAsset": false }
```

The photo's R2 key (`vendors/{vendorId}/catalog/{id}/original.<ext>`) is never returned; `imageUrl` is signed at read time. `thumbnailUrl` stays `null` until `catalog:process` runs (not built).

### `POST /vendors/me/catalog` 🔒

`multipart/form-data`: the item fields plus the photo in **`image`** (**required**, ≤ 10 MB, JPEG/PNG/WebP, checked by its bytes and re-encoded so EXIF and GPS are stripped). Status **201** with the item. The row is created before the upload; if the photo is rejected, the row and anything uploaded are removed. Errors: `400` (no `image`, or invalid fields) · `400 FILE_INVALID_TYPE` · `413 FILE_TOO_LARGE`.

### `GET /vendors/me/catalog` 🔒

Query: `page` (default 1) · `pageSize` (1–100, default 20) · `category` · `isActive`. Newest first. Status 200: `data` is a list of items, `meta.pagination` has `page`, `pageSize`, `total`, `totalPages`.

### `GET /vendors/me/catalog/:id` 🔒

One item. Errors: `404 CATALOG_ITEM_NOT_FOUND`.

### `PUT /vendors/me/catalog/:id` 🔒

`multipart/form-data`, the same fields as `POST`: **every field is replaced**: a field left out takes its default, not its old value (`description`, `style`, `primaryColor` and `estimatedDeliveryDays` become `null`, `availableSizes` `[]`, `inStock` `true`, `currency` `USD`). Send the whole item; use `PATCH` to change a few fields. `image` is optional here: without it the stored photo is not touched. With it the photo is replaced; a photo in another format gets a new key and the old object is deleted, and an item that had no photo (see below) becomes active. A photo in the **same format overwrites the stored one in place before the item is saved**, so a `PUT` that fails after the upload has still changed the photo (the key layout of `CONTRACTS_AND_EVENTS.md` §3.8 has one `original.<ext>` per item). If another request changed the photo while this one was uploading, nothing of this request is saved and the answer is `409 CATALOG_ITEM_CHANGED`: load the item and send it again. This upload is removed unless the other request saved a photo under the same key, in which case the stored photo is whichever upload finished last. Two `PUT`s that both send a photo in the item's **current** format are not detected: both answer 200, the last save wins, and the stored fields and photo can come from different requests. Send one `PUT` at a time per item. If the item was deleted meanwhile the answer is `404 CATALOG_ITEM_NOT_FOUND` (a photo uploaded in that moment can stay in storage, unreferenced). Status 200 with the item. Errors: `404 CATALOG_ITEM_NOT_FOUND` · `409 CATALOG_ITEM_CHANGED` · `400` · `400 FILE_INVALID_TYPE` · `413 FILE_TOO_LARGE`.

### `PATCH /vendors/me/catalog/:id` 🔒

JSON with **at least one** stored item field (an empty body, or one with only `generate3d`, is `400 VALIDATION_ERROR`), e.g. `{ "inStock": false }` or `{ "price": "39.90" }`. Only the fields sent change; the photo cannot change here. Status 200 with the item. Errors: `404 CATALOG_ITEM_NOT_FOUND` · `400`.

### `DELETE /vendors/me/catalog/:id` 🔒

Status **204**. The item's photos are deleted from R2 first, then the row. Deleting is permanent and also removes the item from consumers' saved outfits and its analytics events (database cascade). Errors: `404 CATALOG_ITEM_NOT_FOUND`.

### `GET /vendors/me/analytics` 🔒

**Throttle: 30/min.** Roles `VENDOR_MEMBER` and `VENDOR_ADMIN` (`403 FORBIDDEN` for anyone else; `404 VENDOR_NOT_FOUND` for a vendor role with no vendor). Query: `period` = `YYYY-MM` (UTC, default the current month; anything else is `400 VALIDATION_ERROR`). Status 200, `Cache-Control: no-store`. Three widgets, each a list of **buckets** that are either visible (`suppressed: false` plus counts) or suppressed (`suppressed: true` and no number at all):

```json
{ "period": "2026-12",
  "totals": { "suppressed": false, "impressions": 15420, "clicks": 892, "clickThroughRate": 5.78 },
  "topCategories": [ { "category": "TOP", "suppressed": false, "impressions": 6200, "clicks": 412 },
                     { "category": "DRESS", "suppressed": true } ],
  "sizeDistribution": [ { "size": "M", "suppressed": false, "share": 35 },
                        { "size": "XXL", "suppressed": true } ] }
```

A bucket is suppressed when **fewer than 20 distinct accounts** contributed to it in the month. When the visible buckets add up to a visible total (the categories to the totals, the size shares to 100), the hidden buckets together must stand for at least 20 distinct accounts, because the total minus the visible parts gives their sum; when they do not, the **smallest visible bucket is hidden as well**. `share` is a whole percent of the month's size recommendations on the vendor's items; `clickThroughRate` is a percent with two decimals. **Order:** the visible buckets first (categories by impressions, then clicks, then name; sizes by count, then name), then the suppressed ones by name, so a bucket's place never hints at its number. Nothing in the response names or hashes a user, and a vendor's own staff are not counted. Numbers are computed when asked, from raw events: there is no nightly roll-up yet (DATA_LIFECYCLE.md §3).

### `GET /vendor-api/analytics`

The same aggregates, for a vendor's own server. **Not behind a sign-in**: the credential is the vendor's API key in the **`X-Api-Key`** header (`Authorization` is not read). **Throttle: 30/min.** Same query, response and `Cache-Control: no-store`. A missing, malformed, unknown or revoked key all answer `401 INVALID_API_KEY` alike; a key of a deactivated vendor answers `403 VENDOR_INACTIVE`. A key is found by its hash, so revoking it (`DELETE /vendors/me/api-keys`) stops it at once.

### `POST /catalog/events` 🔒

The shopper app reports what a shopper did with a vendor's item. **Throttle: 120/min.** Requires a verified email. Body (strict, nothing else is accepted): `{ "catalogItemId": "cat_1", "type": "IMPRESSION" | "CLICK", "context": { "occasion"?: Occasion, "source"?: "RECOMMENDATION" | "TRY_ON" | "BROWSE" } }`. The vendor is taken from the item and the user from the token, so a body that names either (or any body data) is `400 VALIDATION_ERROR`. Status **204** in every other case, including an unknown or switched-off item, a vendor's own staff and a repeat of the same event inside a minute: tracking is best effort and its answer reveals nothing. A `CLICK` also moves the item's `clickCount`.

`isActive` is not a field a vendor sets: a new item is active once its photo is stored. An item whose create failed half-way and could not be cleaned up stays inactive with `imageUrl: null`; the `isActive=false` list filter finds it, and a `PUT` with a photo makes it active (or `DELETE` it).

---

## Push notifications

Phones register an **Expo push token** so the API can notify them when something they waited on is done. A token is a credential (whoever holds it can push to that phone), so it is only ever sent _to_ the API: no endpoint returns one, none is logged, and it travels in the request body, not the URL.

### `POST /notifications/push-tokens` 🔒

Register this phone. **Throttle: 10/min.** Status **204**, no body. Body: `token` (**required**, `ExponentPushToken[…]` as `expo-notifications` returns it) · `platform` (**required**, `IOS|ANDROID`). No other keys.
**Idempotent.** A token another account holds **moves to the caller** (a phone handed over, or signed in as someone else): the previous account stops getting its pushes. An account keeps at most **10 phones**; registering another drops the least recently registered. Call it after every sign-in and when the app starts signed in, so a token Expo has changed is replaced.
Errors: `400 VALIDATION_ERROR` (not an Expo token, unknown platform, extra key).

### `DELETE /notifications/push-tokens` 🔒

Stop pushing to this phone (call it on sign-out, with the access token still valid). **Throttle: 10/min.** Status **204**. Body: `token`. Removes only the caller's own row; a token another account holds, or one never registered, gives the same `204`.

**What is pushed.** Only after the work is done and committed, to every registered phone of the owner, and never for a deactivated account: your avatar is ready or failed · a try-on render is done or failed · a photo could not be processed (a _finished_ garment is not pushed: the app shows it) · today's outfit suggestions are ready. The text is generic (`AGENTS/CONTRACTS_AND_EVENTS.md` §5.5) and `data` is `{ type, targetId }` only: never a garment name, photo, measurement or error text, because a lock screen is public. Delivery is best effort and never affects the job; a phone Expo reports as gone is forgotten. **Tokens are also forgotten** when an account deletion is requested and when the password is reset or changed (after a change the phone that made it registers again with its new session).

**Server setting:** pushes are only really sent when `PUSH_ENABLED=true` (otherwise the API logs how many it would have sent). `EXPO_ACCESS_TOKEN` is optional ("enhanced security").

---

## 9. Operational endpoints (not for clients)

Served **without** the `/api/v1` prefix, no bearer token, not wrapped in the envelope.

### `GET /health`

Liveness: `200 { "status": "ok" }`.

### `GET /health/ready`

Readiness: `200 { "status": "ok", "checks": { "database": true, "redis": true } }`, or **`503` with the same bare shape** (`status: "degraded"`, the failing check `false`) — not the error envelope.

### `POST /internal/jobs/:jobId/callback`

Worker → API result delivery (service-to-service only). Headers: `X-Serendeva-Timestamp` (unix seconds) and `X-Serendeva-Signature` = hex `HMAC-SHA256(INTERNAL_SERVICE_SECRET, "<timestamp>.<raw request body>")`. Body: the result envelope (`contractVersion`, `jobId`, `type`, `status: COMPLETED|FAILED`, `entityId`, `result`, `error`, `startedAt`, `finishedAt`, `workerVersion` — see `CONTRACTS_AND_EVENTS.md` §4). Status 200 `{ "success": true }`; duplicate deliveries are no-ops. `400` if the path `jobId` differs from the body's; `403` if the signature headers are missing, the body is over 1 MB, the timestamp is outside the allowed window, or the signature does not match; `400` if the envelope fails validation.

---

## 10. Enum reference

| Enum                    | Values                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `role`                  | `CONSUMER`, `VENDOR_MEMBER`, `VENDOR_ADMIN`, `ADMIN`, `SUPER_ADMIN`                                           |
| `category` (garment)    | `TOP`, `BOTTOM`, `DRESS`, `OUTERWEAR`, `FOOTWEAR`, `ACCESSORY`, `INNERWEAR`, `ACTIVEWEAR`                     |
| `style`                 | `CASUAL`, `FORMAL`, `SMART_CASUAL`, `SPORTY`, `TRADITIONAL`, `STREETWEAR`, `BOHEMIAN`, `VINTAGE`              |
| `season`                | `SPRING`, `SUMMER`, `AUTUMN`, `WINTER`, `ALL_SEASON`                                                          |
| `occasion`              | `DAILY`, `WORK`, `FORMAL_EVENT`, `CASUAL_OUTING`, `PARTY`, `WEDDING`, `INTERVIEW`, `DATE`, `SPORTS`, `TRAVEL` |
| garment `status`        | `UPLOADING`, `PROCESSING`, `READY`, `FAILED`                                                                  |
| avatar `status`         | `PENDING`, `GENERATING`, `READY`, `FAILED`                                                                    |
| job `status`            | `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`                                                                 |
| outfit `source`         | `WARDROBE`, `VENDOR`, `MIXED`                                                                                 |
| calendar event `source` | `APP`, `GOOGLE`                                                                                               |

---

## 11. Error codes

Generic (by status, when no specific code applies): `400 VALIDATION_ERROR` · `401 UNAUTHORIZED` · `403 FORBIDDEN` · `404 NOT_FOUND` · `409 CONFLICT` · `413 PAYLOAD_TOO_LARGE` · `429 RATE_LIMITED` · `500 INTERNAL_ERROR` · `503 SERVICE_UNAVAILABLE`.

| Code                              | HTTP | Meaning                                                                                      |
| --------------------------------- | ---- | -------------------------------------------------------------------------------------------- |
| `AUTH_INVALID_CREDENTIALS`        | 401  | Wrong email or password                                                                      |
| `AUTH_GOOGLE_TOKEN_INVALID`       | 401  | Google ID token invalid or unverified                                                        |
| `ACCOUNT_SUSPENDED`               | 403  | Sign-in refused: the account is suspended (SECURITY.md §2.5) or switched off without a deletion request |
| `AUTH_REFRESH_TOKEN_INVALID`      | 401  | Refresh token invalid, expired or already used                                               |
| `AUTH_VERIFICATION_TOKEN_INVALID` | 401  | Email verification token invalid/expired                                                     |
| `AUTH_RESET_TOKEN_INVALID`        | 401  | Password reset token invalid/expired                                                         |
| `USER_EMAIL_EXISTS`               | 409  | Email already registered                                                                     |
| `EMAIL_DELIVERY_FAILED`           | 503  | `resend-verification` only: the mail provider did not take the message; retry later         |
| `USER_NOT_FOUND`                  | 404  | Account no longer exists                                                                     |
| `ACCOUNT_DEACTIVATED`             | 403  | Account is pending deletion (second line of defence; its tokens normally get `401` first)    |
| `REAUTH_FAILED`                   | 403  | Password / Google confirmation failed (account deletion, password change)                    |
| `PASSWORD_UNCHANGED`              | 400  | New password is the same as the current one (`POST /auth/change-password`)                   |
| `PASSWORD_TOO_COMMON`             | 400  | New password is on the short list of commonly used ones (register, reset, change)            |
| `REAUTH_RATE_LIMITED`             | 429  | Too many failed confirmations on this account; wait before retrying                          |
| `CONSENT_REQUIRED`                | 403  | Body-data consent not granted                                                                |
| `EMAIL_NOT_VERIFIED`              | 403  | The route needs a verified email address (`POST /users/me/body-metrics/detect`)              |
| `SCAN_CANCELLED`                  | 409  | A body scan was cancelled (consent withdrawn / metrics deleted) while it was being started   |
| `BODY_METRICS_NOT_FOUND`          | 404  | No body metrics on file                                                                      |
| `FILE_TOO_LARGE`                  | 413  | Upload over the 10 MB limit                                                                  |
| `FILE_INVALID_TYPE`               | 400  | Upload is not a supported image                                                              |
| `GARMENT_NOT_FOUND`               | 404  | Garment missing or not the caller's                                                          |
| `GARMENT_NOT_READY`               | 409  | Garment still processing/failed or uncategorised                                             |
| `GARMENT_LIMIT_EXCEEDED`          | 400  | 500-garment limit reached                                                                    |
| `AVATAR_NOT_FOUND`                | 404  | No avatar                                                                                    |
| `AVATAR_NOT_READY`                | 409  | Avatar generating, failed or has no model                                                    |
| `AVATAR_HEIGHT_REQUIRED`          | 400  | Photos sent for an avatar with no height in the request or saved (`POST /avatar`)           |
| `OUTFIT_NOT_FOUND`                | 404  | Outfit missing or not the caller's                                                           |
| `OUTFIT_NOT_READY`                | 409  | Outfit has nothing renderable                                                                |
| `OUTFIT_LIMIT_EXCEEDED`           | 400  | ~500-outfit limit reached                                                                    |
| `RATE_LIMIT_EXCEEDED`             | 429  | Daily outfit-suggestion runs or data exports used up                                         |
| `EXPORT_ALREADY_RUNNING`          | 409  | A data export is already being prepared                                                      |
| `EXPORT_NOT_FOUND`                | 404  | No data export was ever requested                                                            |
| `IDEMPOTENCY_CONFLICT`            | 409  | `Idempotency-Key` already used for a different request                                       |
| `IDEMPOTENCY_IN_PROGRESS`         | 409  | First request with this `Idempotency-Key` is still running; retry shortly (`Retry-After: 5`) |
| `JOB_NOT_FOUND`                   | 404  | Job missing or not the caller's                                                              |
| `JOB_ALREADY_ACTIVE`              | 409  | An equivalent job is already queued/running (for outfit suggestions: a run for another kind of suggestion) |
| `JOB_QUEUE_LIMIT`                 | 429  | Too many jobs of that kind already active                                                    |
| `CALENDAR_EVENT_NOT_FOUND`        | 404  | Event missing or not the caller's                                                            |
| `CALENDAR_EVENT_READ_ONLY`        | 409  | Google-synced event field cannot be edited                                                   |
| `CALENDAR_SYNC_FAILED`            | 502  | Google Calendar request failed                                                               |
| `SCHEDULE_NOT_FOUND`              | 404  | Schedule entry missing or not the caller's                                                   |
| `SCHEDULE_DATE_OUTSIDE_EVENT`     | 400  | `date` is not one of the event's days                                                        |
| `SCHEDULE_SLOT_TAKEN`             | 409  | The day (or event) already has a different outfit planned                                    |
| `SCHEDULE_LIMIT_EXCEEDED`         | 409  | 400 upcoming planned outfits reached                                                         |
| `VENDOR_NOT_FOUND`                | 404  | A vendor role with no vendor behind it (any `/vendors/me` route)                              |
| `VENDOR_ALREADY_REGISTERED`       | 409  | The account already belongs to a vendor, or is not a plain consumer account                   |
| `VENDOR_INACTIVE`                 | 403  | The vendor is deactivated; an API key cannot be minted and the catalog cannot be changed     |
| `CATALOG_ITEM_NOT_FOUND`          | 404  | Catalog item missing or another vendor's                                                     |
| `INVALID_API_KEY`                 | 401  | `X-Api-Key` is missing, malformed, unknown or revoked (`/vendor-api` routes)                  |
| `CATALOG_ITEM_CHANGED`            | 409  | Another request changed the item's photo during this `PUT`; nothing was saved, load it and retry |

---

## 12. Documented but not implemented yet

Designed in `AGENTS/API_DESIGN.md` but **not available**: Socket.io `job:progress` and `notification` events (only `job:completed`, `job:failed` and `outfit:suggested` are live) and push receipts (a send is checked when it is made, not later) · vendor size charts, size-recommendation and admin APIs (vendor registration, the profile, the API key and the vendor's own catalog exist; catalog photo processing, `catalog:process`, does not) · `Idempotency-Key` on other routes (only garment upload, avatar create, outfit create and body-metrics detect accept it today) · 3D garment generation (`GET /wardrobe/garments/:id/3d` is a stub).
