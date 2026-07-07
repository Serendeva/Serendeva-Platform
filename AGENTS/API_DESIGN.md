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
| **Docs** | Swagger UI at `/api/docs` |
| **Rate Limit** | Per-endpoint, per-user (see Security doc) |

---

## 2. Authentication Endpoints

### `POST /auth/register`
Create a new consumer account.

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
    "id": "clxyz...",
    "email": "user@example.com",
    "firstName": "Dimath",
    "role": "CONSUMER",
    "accessToken": "eyJ...",
    "refreshToken": "eyJ..."
  }
}
```

### `POST /auth/login`
Authenticate and receive token pair.

### `POST /auth/refresh`
Exchange refresh token for new token pair.

### `POST /auth/logout`
Revoke refresh token.

### `POST /auth/forgot-password`
Send password reset email.

### `POST /auth/reset-password`
Reset password with token from email.

---

## 3. User Endpoints

### `GET /users/me`
Get current user's profile.

### `PATCH /users/me`
Update profile (name, skin tone).

### `PUT /users/me/body-metrics`
Create or update body measurements.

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
Get current body measurements.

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
    "status": "PROCESSING",
    "estimatedTime": 15
  }
}
```

### `DELETE /users/me`
Delete account and all associated data (GDPR compliance).

### `GET /users/me/data-export`
Export all user data as JSON (GDPR data portability).

---

## 4. Wardrobe Endpoints

### `GET /wardrobe/garments`
List user's garments with filtering and pagination.

```
GET /wardrobe/garments?category=TOP&style=CASUAL&page=1&limit=20&sort=createdAt&order=desc
```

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

### `GET /avatar/try-on`
Get avatar dressed in a specific outfit.

```
GET /avatar/try-on?outfitId=clxyz...
```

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
Create a custom outfit manually.

### `GET /outfits/:id`
Get outfit details.

### `POST /outfits/:id/save`
Save a suggestion to your collection.

### `POST /outfits/:id/wear`
Mark outfit as worn (adds to history).

### `DELETE /outfits/:id`
Delete an outfit.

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

### `GET /schedule`
Get outfit schedule for a date range.

```
GET /schedule?from=2026-07-07&to=2026-07-14
```

### `POST /schedule`
Schedule an outfit for a date.

```json
// Request
{
  "outfitId": "outfit_123",
  "date": "2026-07-10",
  "calendarEventId": "evt_789",
  "notes": "Company dinner"
}
```

### `DELETE /schedule/:id`
Remove scheduled outfit.

---

## 9. Vendor Endpoints (B2B — Stage 2)

### `POST /vendors/register`
Register as a vendor partner.

### `GET /vendors/me`
Get vendor profile.

### `POST /vendors/me/catalog`
Upload/sync product catalog.

### `GET /vendors/me/catalog`
List vendor's catalog items.

### `POST /vendors/me/catalog/:id`
Add/update a catalog item.

### `DELETE /vendors/me/catalog/:id`
Remove a catalog item.

### `POST /vendors/me/size-charts`
Upload size chart for a category.

### `GET /vendors/me/analytics`
Get vendor analytics dashboard data.

```json
// Response (200)
{
  "success": true,
  "data": {
    "period": "2026-07",
    "totalImpressions": 15420,
    "totalClicks": 892,
    "clickThroughRate": 5.78,
    "topCategories": [
      { "category": "TOP", "impressions": 6200, "clicks": 412 }
    ],
    "sizeDistribution": {
      "S": 15, "M": 35, "L": 30, "XL": 15, "XXL": 5
    }
  }
}
```

### `POST /vendors/me/api-keys`
Generate API key for FIM access.

---

## 10. Job Status Endpoints

### `GET /jobs/:jobId`
Check async job status.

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

These are consumed **only** by the AI worker (`serendeva-ai` droplet) to report results back to the API. They are excluded from the public Swagger docs, mounted under `/internal`, HMAC-authenticated, and network-restricted. Clients (mobile/web) never call them.

### `POST /internal/jobs/:jobId/callback`
Worker reports terminal job state + result payload.

**Auth:** `X-Serendeva-Signature: <HMAC-SHA256(rawBody, INTERNAL_SERVICE_SECRET)>` + `X-Serendeva-Timestamp` (reject if skew > 5 min). No JWT.

```json
// Request
{
  "type": "garment:process",
  "status": "COMPLETED",          // or "FAILED"
  "entityId": "gar_123",
  "result": {
    "processedImageUrl": "garments/u_1/gar_123/processed.png",
    "category": "TOP",
    "primaryColor": "#4A90D9",
    "asset3DUrl": "garments/u_1/gar_123/model.glb"
  },
  "error": null,
  "contractVersion": "1.0.0"       // job-payload contract version (see REPOSITORY_MANAGEMENT.md)
}

// Response (200)
{ "success": true }
```

> Preferred path is **BullMQ queue events** (no inbound call needed); this HTTP callback exists for richer payloads / immediate side effects. Either way the contract shape is shared via `@serendeva/types`.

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

| Event | Payload | Description |
|---|---|---|
| `job:progress` | `{ jobId, progress, message }` | Real-time job progress |
| `job:completed` | `{ jobId, type, result }` | Job finished successfully |
| `job:failed` | `{ jobId, type, error }` | Job failed |
| `outfit:suggestion` | `{ outfitId, matchScore }` | New outfit suggestion ready |
| `notification` | `{ title, body, action }` | General notification |

---

## 12. Error Codes

| Code | HTTP Status | Description |
|---|---|---|
| `AUTH_INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `AUTH_TOKEN_EXPIRED` | 401 | JWT access token expired |
| `AUTH_REFRESH_TOKEN_INVALID` | 401 | Refresh token revoked or expired |
| `AUTH_FORBIDDEN` | 403 | Insufficient role permissions |
| `USER_NOT_FOUND` | 404 | User doesn't exist |
| `USER_EMAIL_EXISTS` | 409 | Email already registered |
| `GARMENT_NOT_FOUND` | 404 | Garment doesn't exist or not owned |
| `GARMENT_LIMIT_EXCEEDED` | 400 | Max garment count reached |
| `GARMENT_PROCESSING_FAILED` | 500 | AI processing error |
| `AVATAR_NOT_READY` | 409 | Avatar still processing |
| `AVATAR_GENERATION_FAILED` | 500 | Avatar generation error |
| `OUTFIT_NOT_FOUND` | 404 | Outfit doesn't exist |
| `CALENDAR_SYNC_FAILED` | 502 | Google Calendar API error |
| `VENDOR_NOT_FOUND` | 404 | Vendor doesn't exist |
| `FILE_TOO_LARGE` | 400 | Upload exceeds max size |
| `FILE_INVALID_TYPE` | 400 | Unsupported file format |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unhandled server error |
