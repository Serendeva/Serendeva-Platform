# Séréndeva — Security Architecture

> Security policies, threat model, data protection, and authentication design.

---

## 1. Security Principles

| Principle | Application |
|---|---|
| **Defense in Depth** | Multiple security layers — network, application, data |
| **Least Privilege** | Every service/user gets minimum required permissions |
| **Zero Trust** | Every request is authenticated and authorized, even internal |
| **Data Minimization** | Collect only what's needed; anonymize B2B analytics |
| **Secure by Default** | Security features enabled by default, not opt-in |

---

## 2. Authentication Architecture

### 2.1 JWT Token Strategy

**Signing secrets (implemented):** `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` fall back to throwaway dev values only outside production. With `NODE_ENV=production` the API refuses to start unless both are set, differ, are at least 32 characters and are not the development defaults (a public fallback would let anyone forge a token for any account). Errors name the variable, never the value.

```
┌─────────────┐     ┌──────────────┐     ┌──────────────┐
│   Client    │────▶│  /auth/login │────▶│   JWT Pair   │
│             │     │              │     │              │
│             │     └──────────────┘     │ Access Token │
│             │◀────────────────────────│ (15 min)     │
│             │                          │              │
│             │                          │ Refresh Token│
│             │                          │ (7 days)     │
│             │                          └──────────────┘
│             │
│  ┌─────────┴──────────────────────┐
│  │  Authorization: Bearer <AT>    │
│  │  Every API request             │
│  └────────────────────────────────┘
│
│  ┌─────────┴──────────────────────┐
│  │  POST /auth/refresh            │
│  │  When AT expires, use RT       │
│  │  → New AT + RT pair issued     │
│  │  → Old RT invalidated          │
│  └────────────────────────────────┘
```

**Token Configuration:**

| Property | Access Token | Refresh Token |
|---|---|---|
| **Lifetime** | 15 minutes | 7 days |
| **Storage (Mobile)** | Secure MMKV (encrypted) | Secure MMKV (encrypted) |
| **Storage (Web)** | Memory (NOT localStorage) | HttpOnly Secure Cookie (`SameSite=Strict`, path-scoped to `/api/v1/auth`) |
| **Storage (Server)** | not stored | **SHA-256 hash only** in `refresh_tokens` — a DB leak must never yield usable sessions |
| **Rotation** | New on each refresh | Rotated on each use, linked by `familyId` |
| **Revocation** | Account deactivation: `isActive` checked on every request (no blacklist built yet; a Redis `jti` blacklist stays the plan for logout-all / compromise) | `revokedAt` in DB + family revocation |

**Rotation reuse detection (mandatory):** every login creates a token *family* (`familyId`). Each refresh revokes the presented token and issues a child in the same family. If a client ever presents an **already-revoked** token from a family, that is a stolen-token replay → **revoke the entire family**, force re-login, and log a security event. Without this, rotation is cosmetic.

### 2.2 Password Security

```typescript
// Password hashing with Argon2id (winner of PHC)
import * as argon2 from 'argon2';

const hash = await argon2.hash(password, {
  type: argon2.argon2id,  // Hybrid: resistant to side-channel + GPU attacks
  memoryCost: 65536,       // 64 MB
  timeCost: 3,             // 3 iterations
  parallelism: 4,          // 4 threads
});
```

**Why Argon2id over bcrypt:**
- Memory-hard: resistant to GPU/ASIC brute-force
- PHC (Password Hashing Competition) winner
- Configurable memory/time/parallelism tradeoffs

**Password rule (changed 2026-12-15, `docs/decisions/password-policy.md`).** A new password (register, reset, change) is 10 to 128 characters and must not be a commonly used one: the API refuses it with `400 PASSWORD_TOO_COMMON` when it is on a short bundled list (`apps/api/src/modules/auth/password-blocklist.ts`), is one repeated character, is a straight digit or letter run, or contains the product name; case does not matter. There are no composition rules (no "one symbol, one capital"): they push people to `Password1!`, which the list refuses anyway. Sign-in is **not** held to the new length, so an account made under the old 8-character rule still signs in. The list is a screen for lazy choices, **not** a breach check; a k-anonymity lookup against a breach service is a separate decision.

### 2.4 Account-Flow Tokens & Brute-Force Defense

| Token | Rules |
|---|---|
| **Password reset** | 32-byte random, stored **hashed**, single-use, 30-min expiry; success revokes all refresh-token families; `forgot-password` always answers 200 (no account-existence oracle) |
| **Email verification** | Same construction, 24-h expiry; resend rate-limited 3/hour |
| **Email delivery** | Sent through Resend (`RESEND_API_KEY`, `EMAIL_FROM`); production refuses to start without both, so the links (which hold live tokens) are never written to a log there. Registration and `forgot-password` send in the background and never wait on or report the provider's result (no account-existence oracle, no half-registered account); only `resend-verification` reports a failure (`503 EMAIL_DELIVERY_FAILED`). Delivery errors carry the HTTP status and Resend's error name only: never the address, link, token, key or response body. |
| **Password change** (signed in, `POST /auth/change-password`) | The current password is re-proven first by the shared re-auth step (also used by account deletion), so a stolen access token alone cannot change it: a wrong password, or an account with no password (Google-only), is the identical `403 REAUTH_FAILED` (403, not 401, so the app does not treat it as an expired session), and wrong guesses share the login backoff above. The new password follows the registration rule and must differ from the current one. Success, in one transaction, writes the Argon2id hash, **revokes all refresh-token families** and records a `PASSWORD_CHANGE` audit row; the caller then gets one fresh family (new token pair + cookie), push tokens are deleted (as for a reset) and a notice email without link or secret is sent best-effort. Rate-limited 5/hour. **Known limit:** access tokens already issued stay valid until they expire (15 minutes, as for every endpoint, including after a reset), so another device that was signed in keeps working for up to that long; only its refresh ends at once. Closing that gap needs a session id in the access token (see §5.4b follow-up). |
| **Login throttling** | Per-IP rate limit (§5.2) **plus** per-account exponential backoff (2^n s delay after 5 consecutive failures, reset on success) — IP limits alone don't stop distributed credential-stuffing against one account |

### 2.3 OAuth 2.0 Social Login

**Google Sign-In (implemented).** Client-side (mobile native SDK / web Google Identity Services) obtains a Google ID token; `POST /auth/google` verifies it server-side via `google-auth-library`'s `OAuth2Client.verifyIdToken` (checks signature, issuer, audience, expiry) — no authorization-code redirect flow, no callback URI. Rejects if `email_verified !== true`. On success: finds-or-creates the `User` via the `OAuthAccount` identity-link table (keyed by `provider` + Google's `sub` claim), auto-links to an existing password account on matching verified email (setting `isVerified: true`), and issues the normal JWT pair via the same `TokenService` password login uses. Auto-linking to an *unverified* existing account also invalidates its passwordHash and revokes all existing sessions (TokenService.revokeAllForUser), closing an account pre-hijacking gap where an attacker could have pre-registered the victim's email with their own password before the victim's first Google sign-in. An already-verified existing account is unaffected by this (unrelated to the auto-link case). Uses its own Google OAuth client (`GOOGLE_CLIENT_ID`) — separate from the `calendar` module's `GOOGLE_CALENDAR_CLIENT_ID`/`SECRET`, for credential blast-radius isolation.

**Mobile integration note:** `verifyIdToken` checks the token's `aud` claim against a single `GOOGLE_CLIENT_ID` (this backend's web/server client). Native Google Sign-In on Android/iOS must be configured with that same ID as their `serverClientId` (Android) / server client ID (iOS) so the ID token they hand to the app carries this backend's client ID as its audience, not a separate mobile-specific client ID — otherwise every mobile sign-in is rejected. This is a client-side (`apps/mobile`) configuration requirement, not a backend code change, but it's easy to get wrong and nothing server-side will catch a mismatch until a real device tests it.

**Apple Sign-In (still Future)** — required for iOS App Store distribution, not yet implemented. Same `OAuthAccount` table (provider: `"apple"`) is expected to extend to it without a further schema migration.

### 2.5 Account suspension

An operator can suspend an account (#310, #315). There is **no HTTP route** for it: it runs as a command inside the API container, where the configuration already is (`node dist/cli/account.js suspend|lift|erase|export <email> --reason "…" --by <operator>`, see `docs/DEPLOYMENT.md`). Every action that changes something is recorded as an `OperatorEvent` (action, reason, operator, time) in the same transaction, and each transaction locks the account's row first, so two operators acting at once run one after the other. Every reason is shown to the owner (a suspension's in its email, all of them in their data export); the operator's name never is. Suspension is its own state, `User.suspendedAt`, never mixed up with a pending self-deletion:

- **Suspend:** one transaction sets `suspendedAt` (the first one is kept: the 12-month clock runs from it) and `isActive = false`, records an `OperatorEvent`, revokes every refresh token and forgets every phone (push tokens: as after a password reset, whoever holds them may not be the owner; the command's process has no listener for `user.deactivated`, so this is done in the transaction itself). `isActive = false` is what the access-token check (`JwtStrategy`), the refresh, the realtime handshake and the Google Calendar consent callback refuse, so existing sessions end at once. Live Socket.io connections close when their access token expires (the access-token lifetime, `JWT_ACCESS_TTL`, 15 minutes by default): the command runs in its own process and cannot reach the API's sockets. Until then they receive nothing: the job-event listener checks that the owner is still active before every emit and push.
- **Sign-in:** password and Google sign-in answer `403 ACCOUNT_SUSPENDED` once the credentials check out. Only a pending self-deletion is reactivated by signing in; an account that is inactive for any other reason (suspended, or switched off by hand) stays off (`isSwitchedOff`, `modules/auth/account-state.ts`). The reactivating writes carry `suspendedAt: null` in their condition, so a suspension landing mid-sign-in wins. A Google sign-in never links a suspended account.
- **Lift:** records an `OperatorEvent` when it switches the account back on (a lift that changes nothing records nothing), clears `suspendedAt` and switches the account back on, unless the owner had asked for deletion, which stays pending (the nightly purge still runs). It also revokes every refresh token again, so no session outlives a suspension (one issued while the suspension was committing included): the owner signs in afresh. It is also the way to switch back on an account that was switched off by hand (inactive with no pending deletion), which no sign-in will do. A lift is refused once the nightly purge has claimed the account (`purgeStartedAt`, checked in the write itself), so an erasure is never half undone.
- **Notice:** after the commit the owner is emailed the reason, **the date** the account would be erased (365 days after the first suspension; a repeat keeps that date; or the end of the owner's own 30-day deletion grace if they had asked for deletion and it comes first, in which case the email says the deletion still goes ahead rather than that the data is kept), and where to ask about the decision or their data (`PRIVACY_CONTACT_EMAIL`; while it is unset the email says the address will be published in the privacy notice). A lift that switches the account back on sends a short "active again" email, which mentions a suspension only if there was one (an account switched off by hand gets neutral wording); a lift that leaves a pending deletion in place sends nothing. Neither email has a link. A failed email never undoes the change: the command exits 4. Repeating a suspend sends its email again (and records again); a second lift sends nothing, so after a failed "active again" email the operator tells the owner another way.
- **Suspend and the purge:** a suspend is refused once the purge has claimed the account (`purgeStartedAt`): nothing would be true in its email.
- A suspension neither requests nor cancels a deletion: a deletion requested before the suspension still runs when due.
- **Data while suspended, and the 12-month limit (#315):** a suspended account keeps all its data (including a Google Calendar grant), so a lifted suspension loses nothing. It is not kept forever (storage limitation, GDPR Art. 5(1)(e); Sri Lanka PDPA 2022): the nightly purge erases an account still suspended `SUSPENSION_RETENTION_DAYS` (365) days after `suspendedAt`, exactly like a deleted one (tombstone included). The owner cannot sign in, so cannot export or delete it themselves; an access or erasure request from them goes to the privacy contact and an operator runs `account export` (writes the same file `GET /users/me/data-export` gives to standard output, for the operator to send them) or `account erase` (requests deletion exactly as `DELETE /users/me` would: the account is erased 30 days later; a request already pending keeps its date; an account that was already off stays off, since a pending deletion is the one state a sign-in undoes: a hand switch-off gets `suspendedAt` too, so sign-in keeps answering `ACCOUNT_SUSPENDED`). Both are recorded. Their data export includes these operator events (action, reason, date), never the operator's name.
- **Not built:** a legal hold (keeping evidence past a deletion request when a suspension is for abuse or fraud). Owner decision 2026-12-23: not needed yet.

---

## 3. Authorization — RBAC

### 3.1 Role Hierarchy

```
SUPER_ADMIN
    └── ADMIN
         ├── VENDOR_ADMIN (B2B portal)
         │    └── VENDOR_MEMBER
         └── CONSUMER (mobile app)
```

### 3.2 Permission Matrix

| Resource | Consumer | Vendor Member | Vendor Admin | Admin | Super Admin |
|---|---|---|---|---|---|
| Own wardrobe | CRUD | — | — | R* | R* |
| Own avatar | CRUD | — | — | R* | R* |
| Own outfits | CRUD | — | — | R* | R* |
| Body metrics | CRUD | — | — | — | **—** |
| Vendor catalog | R | CRUD | CRUD | R | CRUD |
| Vendor analytics | — | R | R | R | CRUD |
| User management | — | — | — | RU | CRUD |
| System config | — | — | — | R | CRUD |
| AI job queue | — | — | — | R | CRUD |

> `R*` = moderation-only read, and every admin access to consumer content is **audit-logged** (who, what, when, why). **Nobody — including SUPER_ADMIN — can read body metrics through any API.** Measurements are user-private, period; there is no legitimate admin use case, so no endpoint exists. (Earlier drafts granted SUPER_ADMIN read; that was a privacy bug, not a feature.)

### 3.3 Implementation

```typescript
// Custom decorator
@Roles(Role.CONSUMER, Role.ADMIN)
@UseGuards(JwtAuthGuard, RolesGuard)
@Get('wardrobe')
async getWardrobe(@CurrentUser() user: UserPayload) {
  return this.wardrobeService.findByUserId(user.id);
}

// Guard implementation
@Injectable()
export class RolesGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRoles) return true;
    const { user } = context.switchToHttp().getRequest();
    return requiredRoles.some((role) => user.roles?.includes(role));
  }
}
```

**Status (audited 2026-10-23, `docs/SECURITY_AUDIT_2026-10.md`):** there is no global JWT guard: each controller opts in, and `test/route-inventory.e2e-spec.ts` fails when a route is neither guarded nor in its reviewed public list. `@Roles` / `RolesGuard` are used by no route yet (vendor, analytics and admin are stubs), so the matrix above is not enforced anywhere; a route that uses `@Roles` without `RolesGuard` fails the same test.

**Update 2026-11-30 (BL-056):** the vendor account routes (`GET /vendors/me`, `POST /vendors/me/api-keys`) are the first to use `@Roles` with `RolesGuard`, so the vendor-admin and vendor-member rows are now enforced for those routes; the rest of the matrix (catalog, analytics, admin) still has nothing to enforce. The role is read from the account row on every request. Vendor API keys are 256 random bits shown once and stored as a SHA-256 hash. **Update 2026-12-22 (BL-141):** an admin can revoke the key (`DELETE /vendors/me/api-keys`, also for a deactivated vendor), and `GET /vendors/me` shows only when the key was made (`apiKeyCreatedAt`). The portal shows a new key once, in a dialog; closing it drops the key from React state and from the React Query mutation cache (`gcTime: 0`), and it is never written to storage.

**Update 2026-12-06 (BL-057):** the vendor catalog routes (`/vendors/me/catalog`, all five methods plus `GET :id`) use `@Roles(VENDOR_MEMBER, VENDOR_ADMIN)` with `RolesGuard`, and every query is scoped to the caller's vendor (another vendor's item is `404`, the same as a missing one). Covered by `test/idor-sweep.e2e-spec.ts` (another vendor's id on `GET`, `PUT`, `PATCH` and `DELETE`), `test/data-isolation.e2e-spec.ts` (the reads carry no consumer data) and `test/vendor.e2e-spec.ts` (the list holds only the caller's items). Admin still has nothing to enforce.

**Update 2026-12-28 (BL-060):** `GET /vendors/me/analytics` uses `@Roles(VENDOR_MEMBER, VENDOR_ADMIN)` with `RolesGuard` and answers for the caller's own vendor only. `GET /vendor-api/analytics` is the first route opened by a vendor API key: `VendorApiKeyGuard` reads `X-Api-Key` only (never `Authorization`), checks its shape before hashing, finds the vendor by the key's SHA-256, and answers a missing, malformed, unknown or revoked key with the same `401 INVALID_API_KEY`; it is listed in `test/route-inventory.e2e-spec.ts` with its guard. `POST /catalog/events` takes neither the vendor nor the user from the body (the schema is strict) and answers `204` however the event was handled, so it cannot be used to find item ids. Covered by `test/analytics.e2e-spec.ts`.

---

## 4. Data Protection

### 4.1 Data Classification

| Classification | Examples | Protection Level |
|---|---|---|
| **Critical** | Body measurements, photos, biometric data | Encrypted at rest + transit, isolated access |
| **Sensitive** | Email, password hash, preferences | Encrypted at rest + transit |
| **Internal** | Wardrobe items, outfits, calendar events | Encrypted in transit |
| **Public** | Vendor catalog items, style categories | Standard protection |

### 4.2 Biometric Data Isolation

> **SRS NFR-14 (Vendor Data Access Restriction):** Consumer body metrics must be strictly isolated from B2B analytics. *(Previously miscited as NFR-03, which is AR rendering performance.)* Aggregates shown to vendors additionally enforce a **k-anonymity floor of k = 20** — buckets derived from fewer than 20 distinct users are suppressed (`DATA_LIFECYCLE.md` §6).

```
┌─────────────────────────────────────────┐
│          Consumer Data Space            │
│                                          │
│  body_metrics table                      │
│  ├── Encrypted at rest (disk-level)     │
│  ├── App-layer scoping: EVERY query     │
│  │   filters by the JWT's userId        │
│  ├── Access: only user's own records    │
│  └── NEVER exposed to vendor APIs       │
│                                          │
│  body photos                             │
│  ├── TRANSIENT ONLY: tmp/body-photos/…  │
│  │   destroyed after processing         │
│  │   (SRS FR-09; DATA_LIFECYCLE.md §1)  │
│  └── never referenced by any table      │
│                                          │
│  garment photos (R2, users/… prefix)     │
│  ├── Signed URLs, 1-hour expiry         │
│  └── NEVER exposed to vendor APIs       │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│          B2B Analytics Space            │
│                                          │
│  Only receives:                          │
│  ├── Anonymized trend data              │
│  ├── Aggregated size distributions      │
│  ├── Category popularity metrics        │
│  └── Recommendation conversion rates    │
│                                          │
│  NEVER receives:                         │
│  ├── Individual user identifiers        │
│  ├── Body measurements                  │
│  ├── User photos                        │
│  └── Personal preferences               │
└─────────────────────────────────────────┘
```

### 4.3 Encryption

| Layer | Method |
|---|---|
| **In Transit** | TLS 1.2 and 1.3 (`ssl_protocols TLSv1.2 TLSv1.3` in `docker/nginx/templates/default.conf.template`; 1.2 stays on for older Android phones; Cloudflare in front once a domain exists) |
| **At Rest (DB)** | Full-disk / volume encryption on the Postgres host (LUKS or the DO volume's at-rest encryption) — Postgres stores plaintext on an encrypted disk. *(Was Neon's built-in AES-256; self-hosting moves this responsibility to the host.)* |
| **At Rest (Storage)** | Cloudflare R2 built-in encryption |
| **Sensitive Fields** | Node's built-in `crypto` (AES-256-GCM, key from env `FIELD_ENCRYPTION_KEY`, per-value random IV) — applied to **OAuth tokens** (`CalendarConnection`) at MVP. *(There is no official `@nestjs/crypto` package — earlier drafts citing it were wrong.)* |
| **Body metrics** | **Deliberate decision:** stored as plain numeric columns, protected by disk-level encryption + strict app-layer scoping + the vendor-isolation boundary — NOT app-layer encrypted at MVP, because encrypted floats can't be range-queried (size matching is the core feature) and the key would sit in the same process anyway. Revisit if compliance demands it; the mitigation is isolation, not ciphertext. |
| **File Access** | Pre-signed URLs with 1-hour expiry for private assets; DB stores object keys only (`DATABASE_SCHEMA.md` §3.6) |

**Evidence (2026-10-23):** `test/idor-sweep.e2e-spec.ts` asserts, for every id-taking route, that another user's id is answered exactly like an unknown id and changes nothing; `test/data-isolation.e2e-spec.ts` asserts that measurements, credentials and tokens stay out of logs (incl. failing writes and the OAuth `code`/`state`), responses, job payloads, Socket.io and push payloads. Request URLs are logged with credential query parameters redacted, and a Prisma error's message (which quotes the call arguments) is never logged for a 5xx.

### 4.4 Error tracking (Sentry)

Sentry is a third party, so it receives **no consumer data**: no request or response bodies, no cookies, no headers except `Content-Type` and `User-Agent`, no query-string values, no emails or IP addresses, no tokens or passwords, no body measurements, no local variables, no `extra` data or custom contexts. A signed-in user appears only as their opaque id. This is enforced in code, twice: the SDK's `dataCollection` options switch every category off (`sendDefaultPii` no longer exists in `@sentry/nestjs` v11, whose defaults collect everything), and `sentry-scrub.ts` rebuilds every event from an allow-list of fields and pattern-scrubs the strings that survive (JWTs, bearer tokens, signed-URL signatures, emails, `password=`/`token=` pairs, measurement keys, `tmp/body-photos/` keys). Only unexpected failures (non-HTTP errors and 5xx) are sent, never 4xx. Details and limits: `OPERATIONS_AND_RELIABILITY.md` section 3.3. Turn the project's "Prevent Storing of IP Addresses" setting on in Sentry as well.

**Web app (BL-064):** the vendor portal reports to its own Sentry project with the same two layers: `apps/web/src/lib/sentry/sentry-options.ts` (every `dataCollection` category off except the `Content-Type` and `User-Agent` request headers, no tracing, no session replay, no release-health sessions, logs never sent) and `sentry-scrub.ts`, which also removes vendor API keys (`srd_…`) and R2 object keys (`users/…`, `vendors/…`). It starts only in a production build with `NEXT_PUBLIC_SENTRY_DSN` set, in the browser, on the server and in middleware. The build sends nothing to Sentry: no telemetry, no release, no source maps, so stack traces stay minified. Checked 2026-12-22 on a local production build: a thrown error carrying a fake JWT, API key, email, measurement and photo key left the browser with each one replaced, and Sentry answered 200. Turn "Prevent Storing of IP Addresses" on for the web project too: the SDK asks Sentry not to infer the IP (`infer_ip: never`), and the setting is the second layer.

**Row-Level Security (honest status):** true Postgres RLS doesn't compose naturally with Prisma (single DB role, no per-request `SET`). MVP relies on **mandatory app-layer scoping** — every consumer-data query filters by the authenticated `userId`, enforced by code review + tests that assert cross-user access returns 404. Real RLS (via a session GUC set per transaction) is a Stage-2 hardening item, not something we claim today.

---

## 5. API Security

### 5.1 Middleware Pipeline

```typescript
// Applied globally in main.ts
app.use(helmet(helmetOptions()));            // Security headers (config/security-headers.config.ts)
app.enableCors({
  origin: [MOBILE_ORIGIN, WEB_ORIGIN],       // Strict origin whitelist
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
});
// Validation is the shared Zod schemas through `ZodValidationPipe` (registered in app.module.ts): most bodies
// are `.strict()` (unknown keys are a 400); calendar events and garment bodies strip them. Not class-validator.
```

### 5.2 Rate Limiting

| Endpoint Type | Limit | Window |
|---|---|---|
| **Auth endpoints** (login, register) | 5 requests | 1 minute |
| **Upload endpoints** (photos) | 10 requests | 1 minute |
| **Read endpoints** (wardrobe, outfits) | 100 requests | 1 minute |
| **AI processing** (try-on, recommendations) | 20 requests | 1 minute |
| **B2B API** | 1000 requests | 1 minute |

### 5.3 Input Validation

- **All inputs** validated via Zod schemas (shared `@serendeva/types`, applied by `ZodValidationPipe`)
- **File uploads**: max 10MB; type verified by **magic-byte sniffing** (never the extension or `Content-Type` header); allowed: JPEG/PNG/WebP; dimensions 300–8192 px; **re-encoded with `sharp`**, which strips EXIF/GPS metadata and neutralizes malformed-image exploits (`DATA_LIFECYCLE.md` §2)
- **SQL injection**: prevented by Prisma's parameterized queries
- **XSS**: prevented by Helmet + content type validation
- **CSRF**: mobile and bearer-token requests are immune (no ambient credentials). **The web refresh-token cookie is the exception** — `POST /auth/refresh` and `POST /auth/logout` ride a cookie, so they are CSRF-relevant: defended by `SameSite=Strict`, path-scoping the cookie to `/api/v1/auth`, and strict `Origin`-header validation on those routes. *(The earlier blanket "CSRF: not applicable" contradicted our own cookie design.)*

### 5.4 Security Headers (via Helmet)

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY                         (API: Helmet `frameguard: deny`)
X-XSS-Protection: 0 (deprecated, CSP preferred)
Content-Security-Policy: default-src 'self'; ...; frame-ancestors 'none'   (API: Helmet defaults, frames refused)
Strict-Transport-Security: max-age=31536000; includeSubDomains   (nginx sets the one a client sees, hiding the API's and the web app's; the same value as Helmet's)
Referrer-Policy: strict-origin-when-cross-origin   (nginx sets the one a client sees and hides the upstream copies; the API's own Helmet value is no-referrer)
Referrer-Policy: no-referrer   (nginx, on /verify-email and /reset-password only: their query holds a one-time token)
```

**Web app (Next.js, BL-085):** `apps/web/src/middleware.ts` sends an enforced Content-Security-Policy with a fresh nonce on every page: `script-src 'self' 'nonce-…' 'strict-dynamic'` (no `unsafe-inline`, no `unsafe-eval` outside `next dev`), `style-src 'self' 'unsafe-inline'` (Radix and Next set style attributes, which a nonce cannot cover), `img-src 'self' data: blob:` plus the object-storage origin from `NEXT_PUBLIC_STORAGE_URL`, where signed catalog photo links point (BL-142), `connect-src 'self'` plus the API origin when `NEXT_PUBLIC_API_URL` is on another host and the Sentry ingest origin taken from `NEXT_PUBLIC_SENTRY_DSN` (BL-064), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. `next.config.ts` adds `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, a `Permissions-Policy` that turns off camera, microphone, geolocation, payment, USB and Topics, and HSTS (no effect over plain http). Measurements and Lighthouse scores: `docs/WEB_PERFORMANCE.md`.

**One-time tokens stay out of the logs (#308).** Email links carry the address and a one-time token in the query (`/verify-email?…&token=…`, `/reset-password?…&token=…`). nginx logs the access log in its own `no_query` format (the path only, and the Referer without its query), the two pages above send `Referrer-Policy: no-referrer` so the token never leaves them as a Referer, and an upstream error on them is not written to nginx's error log (its format always includes the request line). The API's request log keeps the URL and the Referer but replaces the value of `token`, `code`, `state`, `email` and the other credential parameters (`http-logger.config.ts`). CI checks the nginx side (`docker` job).

**Checked on the local rig (2026-12-14 and 2026-12-15):** the API's own headers (Helmet). **Checked 2026-12-22 on a local production build:** the web app's headers (`curl -I`, `apps/web/e2e/security-headers.spec.ts`). What a client sees through nginx and TLS is **not** checked: no server exists yet (BL-063); the CI `docker` job checks the nginx template with a self-signed certificate.

**API documentation:** Swagger UI (`/docs`) and the OpenAPI document (`/docs-json`) are **not served when `NODE_ENV=production`** (`areApiDocsEnabled`), and nginx answers 404 for `/docs*` as a second layer. They stay on in development and on the local rig (`NODE_ENV=staging`), where `pnpm qa:api-fuzz` reads `/docs-json`.

### 5.4b Push tokens

An Expo push token is a credential: anyone holding one can push to that phone through Expo (unless `EXPO_ACCESS_TOKEN` enhanced security is on, which production should set). So: the token is accepted only in a request **body** (a URL lands in access logs), never returned by any endpoint, never logged (errors from the sender carry the status code, not the request), and belongs to **one account at a time** — registering it under another account moves it, so a handed-over phone stops receiving the old owner's pushes. Tokens are deleted on account-deletion request and on password reset or change (all sessions ended; the phone that changed its password registers its token again with its new session), and the sender skips deactivated accounts. A push shows on a lock screen: its text is generic and its `data` is `{ type, targetId }`, never a name, photo, measurement or error text.

**Known limits (accepted, reviewed 2026-10-23).** (1) A push token is tied to an account, **not to a login session**: the access token carries no session id (`jti` is random), so the server cannot tell which phone a sign-out belongs to. The app unregisters its token on sign-out, the next account to register the same phone takes it over, Expo's `DeviceNotRegistered` deletes dead ones, and deletion, password reset and password change delete all of an account's; a phone signed out while offline can therefore keep getting the previous account's *generic* pushes (type + id, no names) until one of those happens. (2) Registering a token another account holds **moves it without proof of possession**: the legitimate case (the same phone, a different account) needs that to work silently, and the token is a secret only the phone and Expo know, so whoever has it can already push to the phone through Expo unless `EXPO_ACCESS_TOKEN` enhanced security is on (set it in production). (3) After a password reset or change, an access token issued before it stays valid until it expires (15 minutes, as for every endpoint), so it could register a token in that window. **Follow-up if these matter:** put the refresh family id (`sid`) in the access token, store it on `PushToken`, delete tokens when the family is revoked and refuse registration from a revoked family. That is a change to the auth core (one extra lookup per request), not to push.

### 5.5 WebSocket (Socket.io) Security

The realtime gateway (`CONTRACTS_AND_EVENTS.md` §5) follows the same trust model as REST:

- **Auth in the handshake only.** The access JWT is read from `handshake.auth.token`; a token in the URL, query or a header is never read (URLs end up in logs). Signature, expiry and `type === 'access'` are enforced; any failure is refused with a generic `Unauthorized` / `4401` that does not say why.
- The handshake does the same single `isActive` lookup as `JwtStrategy` (a deactivated account's token is refused), and deleting an account drops its live sockets. The socket is also disconnected at token expiry, so a stolen token cannot hold a live connection beyond its lifetime.
- **Isolation by room.** A socket joins exactly `user:{userId}` (taken from the verified token, never from client input) and every user-scoped emit targets that room, so one user cannot receive another's events.
- **No inbound surface.** The server registers no client-event handlers, so a client cannot trigger or forge pushes; `maxHttpBufferSize` is 1 KB.
- **Bounded resources.** At most 5 live sockets per user (oldest told `connection:evicted`, then dropped); WebSocket transport only. Origin is not enforced on WebSocket upgrades (browsers don't apply CORS to them); the bearer token is the access control.
- **Safe payloads.** Pushes carry the client-safe job projection, never raw worker results, storage keys, body metrics or internal error text. Payloads are validated against shared schemas before emit.

---

## 6. Infrastructure Security

### 6.1 Network

- DigitalOcean firewall: only ports 80, 443, 22 open
- SSH: key-based only, no password auth, non-standard port
- Internal services (Redis, PostgreSQL) not exposed to internet
- Docker network isolation between containers

### 6.2 Cross-Host Worker Communication (two droplets)

Because the **AI worker runs on a separate droplet** (`serendeva-ai` repo) and reaches the API and queue over the public network, the trust boundary between the two services must be explicit:

| Concern | Control |
|---|---|
| **Queue access** | Both droplets authenticate to **Upstash Redis** with its TLS endpoint + token; the token is never shipped to clients. Rotate on staff change. |
| **Worker → API callback** | The worker calls `POST /internal/jobs/:id/callback` with an **HMAC signature** (`X-Serendeva-Signature`) over the raw body using a shared `INTERNAL_SERVICE_SECRET`. The API rejects unsigned/expired (timestamped) requests. This path is **not** exposed through the public API docs (`@ApiExcludeController`, asserted by the route-inventory test) and is IP/network-restricted where possible. |
| **No direct DB access from worker** | The worker does **not** hold database credentials. It reports results via queue/callback only; the API is the sole writer of domain tables. (Optional: a narrowly-scoped, separate DB role if direct writes ever become necessary.) |
| **Asset access** | The worker uses **scoped R2 credentials**, not full-bucket admin keys. R2 scopes a token to a bucket, not a prefix, so the worker has its own bucket (read and write) and a **read-only** token for the assets bucket; the API checks every key a result names belongs to the job's own folder before copying it across (`docs/decisions/worker-bucket.md`). **Still open:** the read-only token can read the whole assets bucket, including `tmp/exports/`. |
| **Least privilege** | Worker droplet firewall: outbound to Upstash/R2/API only; inbound SSH (key-only) from admin IPs. No public inbound app port unless the signed callback model is inverted. |
| **Secret isolation** | The two repos have **independent secret stores** (GitHub Environments / DO app-level env). A leak in one repo does not expose the other's full secret set; only the shared `INTERNAL_SERVICE_SECRET` and Upstash/R2 tokens overlap. |

### 6.3 Secrets Management

```yaml
# .env files per app (NEVER committed)
# Use DigitalOcean environment variables for production
# Use Doppler or similar for team secret sharing

DATABASE_URL=postgresql://...     # self-hosted Postgres connection string
REDIS_URL=redis://...             # Upstash connection string
JWT_SECRET=<256-bit random>       # Generated via crypto.randomBytes(32)
JWT_REFRESH_SECRET=<256-bit>      
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=...
R2_WORKER_BUCKET_NAME=...         # optional: the AI worker's own bucket (docs/decisions/worker-bucket.md)
R2_ENDPOINT=...
```

### 6.4 Dependency Security

- `pnpm audit` in CI pipeline — block deploys on critical vulnerabilities
- Dependabot / Renovate for automated dependency updates
- Lock file integrity verification

---

## 7. Compliance Considerations

| Regulation | Applicability | Our Approach |
|---|---|---|
| **GDPR** | EU users (body data = biometric) | Explicit consent, right to deletion, data portability |
| **CCPA** | California users | Privacy policy, opt-out of data sale |
| **PDPA** | Sri Lankan data protection | Compliance with local regulations |

### User Rights Implementation

| Right | Implementation |
|---|---|
| **Right to Access** | `POST` + `GET /users/me/data-export` — an async export of the user's own data as one JSON file behind a 1-hour signed link (`DATA_LIFECYCLE.md` §4; never credentials, tokens, IPs or body photos) |
| **Right to Deletion** | `DELETE /user/account` — cascading delete of all data + R2 assets |
| **Right to Portability** | The same export: wardrobe, outfits, measurements and history as versioned JSON (`exportVersion`) |
| **Consent Management** | Explicit opt-in for body metric collection, photo processing. Stored as `User.bodyDataConsentAt` (null = no consent); set via `PUT /users/me/consents/body-data`; enforced by `BodyDataConsentGuard` on body-data write routes and on `POST /avatar` (photos and metrics-built avatars; it runs before the upload is parsed). Viewing/deleting an avatar and try-on need no consent. Revoking blocks further writes and **cancels a body scan in flight** (job failed, photos deleted, a late worker result ignored; the result handler also re-checks consent before storing). Existing data is deleted via `DELETE /users/me/body-metrics`, which cancels a running scan first so its result cannot bring the data back |

---

## 8. Incident Response

1. **Detection** — Sentry alerts on unusual error patterns, rate limit triggers
2. **Containment** — Automated token revocation, IP blocking via Cloudflare
3. **Investigation** — Structured logging with correlation IDs for request tracing
4. **Recovery** — Restore from the latest Postgres backup (`pg_dump`/PITR, `OPERATIONS_AND_RELIABILITY.md` §10), R2 versioning
5. **Post-mortem** — Document and update security measures
