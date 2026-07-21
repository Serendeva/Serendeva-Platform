# Google Sign-In — Design

**Owner:** Dimath (`auth` module). **Status:** approved, pending implementation plan.

## Goal

Let consumers register/log in with a Google account, on top of the existing email+password flow, without disturbing `TokenService` (JWT issuance/rotation is provider-agnostic — Google sign-in just needs to reach the same `issueTokenPair` call password login already uses).

Resolves `SECURITY.md` §2.3, currently a 3-bullet "(Future)" stub.

## Non-goals

- **Google Calendar OAuth** — separate concern, separate module (`calendar`), separate owner (Malan per `WORKLOAD_DISTRIBUTION.md`), separate model (`CalendarConnection`, already in `DATABASE_SCHEMA.md`). This design deliberately keeps the two decoupled — see "Shared config" below for the one intentional connection point.
- **Apple Sign-In** — still future, per `SECURITY.md` §2.3. The `OAuthAccount` model is shaped to support it later (`provider` column) but nothing Apple-specific is implemented here.
- **Frontend/mobile integration** — backend-only. Mobile's Google Sign-In SDK (native) or web's Google Identity Services (JS) are the client-side pieces that produce the ID token this design consumes; wiring those is separate scope (`apps/mobile`, `apps/web`, not owned by `auth`).
- **Account un-linking / manage-connected-accounts UI** — not in scope; `OAuthAccount` rows are created but there's no endpoint to remove one yet.

## Architecture

Verify a Google-issued ID token server-side (via `google-auth-library`'s `OAuth2Client.verifyIdToken`) rather than implementing the full OAuth authorization-code redirect flow. This works identically for mobile and web clients — both obtain an ID token client-side and hand it to the backend in one call. No callback URI, no CSRF-state dance, no session on the NestJS side during the handshake.

```
apps/api/src/modules/auth/
  services/google-auth.service.ts   # NEW — verifies idToken, find-or-create, returns AuthResult
  services/auth.service.ts          # MODIFY — login() gets a null passwordHash guard
  dto/google-auth.dto.ts            # NEW
apps/api/src/config/google.config.ts # NEW — shared with future calendar OAuth
packages/database/prisma/schema.prisma # MODIFY — OAuthAccount model, User.passwordHash nullable
packages/types/src/user.ts           # MODIFY — googleAuthSchema
```

## Data model

```prisma
model OAuthAccount {
  id                String   @id @default(cuid())
  provider          String   // "google" (future: "apple")
  providerAccountId String   // Google's `sub` claim — stable, unique per Google account
  userId            String
  createdAt         DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
  @@unique([userId, provider])   // one Google link per user
  @@map("oauth_accounts")
}
```

`User.passwordHash` changes `String` → `String?`. Rationale and alternatives considered (sentinel unusable-hash, full credential-table normalization) are recorded in the decision log below — short version: nullable is the standard pattern for shared-User-table auth (matches Prisma's own NextAuth/Auth.js reference schemas), and the risk it trades for (a missed null-check) is closed by putting the check at exactly one call site.

`User.oauthAccounts OAuthAccount[]` relation added alongside the existing `authEvents`, `refreshTokens` relations.

This is **not** `CalendarConnection` — that model stores long-lived, encrypted (`SECURITY.md` §4.3) calendar-scope access/refresh tokens for ongoing Calendar API access, owned by the `calendar` module. `OAuthAccount` stores only an identity link (no tokens at all — the ID token is verified once and discarded, never persisted).

## API contract

### `POST /auth/google`

```json
// Request
{ "idToken": "eyJhbGci..." }

// Response 200 (both new-account and existing-account cases — see decision log)
{
  "success": true,
  "data": {
    "user": { "id": "...", "email": "...", "firstName": "...", "lastName": "...", "role": "CONSUMER", "isVerified": true },
    "accessToken": "...",
    "refreshToken": "..."
  }
}
```

Same envelope, same `AuthResponseDto` shape as `/auth/register` and `/auth/login` — the frontend treats all three interchangeably.

Rate limit: `@Throttle({ default: { limit: 5, ttl: 60_000 } })`, same bucket as login/register (`SECURITY.md` §5.2).

Refresh cookie: `setRefreshCookie` runs identically to the password flow — no special-casing downstream of `AuthResult`.

## Flow

`GoogleAuthService.signIn(idToken: string): Promise<AuthResult>`

1. `client.verifyIdToken({ idToken, audience: googleConfig.clientId })`. Throws (bad signature / wrong audience / expired) → catch and throw `InvalidGoogleTokenException` (401, code `AUTH_GOOGLE_TOKEN_INVALID`). Never surface Google's raw error to the client.
2. Extract payload: `sub`, `email`, `email_verified`, `given_name`, `family_name`.
3. If `email_verified !== true` → throw `InvalidGoogleTokenException` (don't trust an unverified email as an identity claim).
4. `OAuthAccount.findUnique({ provider_providerAccountId: { provider: 'google', providerAccountId: sub } })`:
   - **Found** → load `.user`, go to step 6.
   - **Not found** → `User.findUnique({ where: { email } })`:
     - **Found** (auto-link, confirmed decision) → `OAuthAccount.create` pointing at that user; if `!user.isVerified`, set `isVerified: true`. Go to step 6.
     - **Not found** → in one transaction: `User.create({ passwordHash: null, isVerified: true, email, firstName: given_name, lastName: family_name })` + `OAuthAccount.create`. Go to step 6.
5. (folded into 4)
6. `TokenService.issueTokenPair({ id: user.id, role: user.role })` — identical to password login/register. Return `{ user: toPublicUser(user), ...pair }`.

`AuthService.login` gets one added guard: if `user.passwordHash === null`, throw `InvalidCredentialsException` before calling `PasswordService.verify` (which would otherwise be called with `null` and either throw an unhandled error or, worse, need its own silent-null-handling). Error message stays generic — doesn't reveal "this account uses Google" (same no-oracle principle as `forgot-password`).

## Config (the Malan hand-off)

`AGENTS/AGENT_GUIDELINES.md` already reserves `GOOGLE_CALENDAR_CLIENT_ID`/`GOOGLE_CALENDAR_CLIENT_SECRET` for the `calendar` module's own Google OAuth client — separate names, not shared. Keeping sign-in on its own client (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`) matches that existing convention and is better security practice besides: if one credential set leaks, the other flow is unaffected. Two independent Google Cloud OAuth clients in the same project is normal and Google-supported.

`apps/api/src/config/google.config.ts`:
```typescript
export const googleConfig = registerAs('google', () => ({
  clientId: process.env.GOOGLE_CLIENT_ID ?? '',
}));
```
(No client secret — ID-token verification only needs the client ID as `audience`.)

"Easy for Malan" now means: the same `registerAs`-per-file config pattern (`google.config.ts` next to `jwt.config.ts`, `database.config.ts`, etc., all wired in `config.module.ts`) is there for him to copy verbatim as `google-calendar.config.ts` against his already-reserved env vars — no new pattern to invent, no shared file to coordinate on, no risk of the two flows touching each other's credentials.

No code in `calendar` is touched by this work.

## Error handling

New exception `InvalidGoogleTokenException extends UnauthorizedException` (code `AUTH_GOOGLE_TOKEN_INVALID`, 401) in `apps/api/src/modules/auth/exceptions/auth.exceptions.ts`, alongside the existing three.

## Testing

- `google-auth.service.spec.ts`: mock `OAuth2Client.verifyIdToken`. Cases — new user created; auto-link to existing password user (and `isVerified` flips true); repeat sign-in resolves via existing `OAuthAccount` (no duplicate `User`/`OAuthAccount` rows); unverified email rejected; verification throw rejected, mapped to `InvalidGoogleTokenException`.
- `auth.service.spec.ts`: add case — user with `passwordHash: null` attempting `login()` gets `InvalidCredentialsException`, not a crash.
- `auth.e2e-spec.ts` (or new `auth-google.e2e-spec.ts`): `POST /auth/google` happy path with a mocked verifier (no real Google network call in tests).

## Doc updates required (part of this work, not follow-up)

1. `AGENTS/API_DESIGN.md` §2 — add `POST /auth/google`; §12 error table — add `AUTH_GOOGLE_TOKEN_INVALID`.
2. `AGENTS/SECURITY.md` §2.3 — replace the "(Future)" stub with this design's summary (verification method, auto-link rule, isVerified behavior); explicitly note Apple Sign-In remains unbuilt and Calendar OAuth is tracked separately in §4.3.
3. `AGENTS/DATABASE_SCHEMA.md` — document `OAuthAccount` (mirror the `AuthEvent` doc-entry style); note `passwordHash` nullability and why.
4. `AGENTS/AGENT_GUIDELINES.md` — add `GOOGLE_CLIENT_ID` to the env-var list, next to the already-present (separate, calendar-owned) `GOOGLE_CALENDAR_CLIENT_ID`/`GOOGLE_CALENDAR_CLIENT_SECRET`.
5. `apps/api/.env.example` — same var.
6. `PROGRESS.md` — dated Changelog line (no box tick yet — full `auth` module, incl. verification/reset, still in progress).
7. `apps/api/src/app.module.ts` — pino `redact` list gets `req.body.idToken` added. The existing `'*.token'` wildcard matches a field literally named `token`, not `idToken` — a real gap this design would otherwise reintroduce (never-log-secrets rule, `CLAUDE.md`).

## Decision log

- **Verification method: ID-token verification, not authorization-code redirect flow.** The classic `passport-google-oauth20` pattern (named in `FOLDER_STRUCTURE.md`'s illustrative tree as `google-oauth.strategy.ts`) assumes a browser-redirect web flow. This product is mobile-first (`apps/mobile`, Expo); mobile Google Sign-In SDKs hand the client an ID token directly, no redirect capable of hitting a backend callback URI. ID-token verification via `google-auth-library` covers both mobile and web uniformly and is simpler to test (no redirect/state/callback surface). Flagging as a deviation from the illustrative file name in `FOLDER_STRUCTURE.md`, not from any binding contract.
- **Account linking: auto-link on matching, Google-verified email.** Confirmed with Dimath. Google's `email_verified: true` is treated as sufficient proof of ownership — same trust boundary every "Sign in with Google" implementation uses.
- **`passwordHash` nullable, not a sentinel/normalized-out.** Confirmed with Dimath after reviewing three options (nullable / Django-style sentinel hash / fully normalized credential table). Nullable + a single guarded call site in `AuthService.login` was chosen as the standard, lowest-churn pattern; revisit if a third auth provider makes the `User` table's shape awkward.
- **`OAuthAccount` generic (not a `googleId` column on `User`).** Because Apple Sign-In is documented as a required (not speculative) future requirement in `SECURITY.md` §2.3, a provider-keyed table avoids a second schema migration later — this is not speculative YAGNI-violating design, it's building for a requirement that's already written down.
- **Single `GOOGLE_CLIENT_ID` as the verification audience — mobile must use it as `serverClientId`.** `verifyIdToken` only accepts tokens whose `aud` claim matches this one client ID. If Android/iOS native Google Sign-In were configured with their own separate client IDs (a common default), every mobile-issued token would be rejected — nothing in this backend design or its mocked tests can catch that, since it's a client-side configuration fact, not a server bug. Flagged explicitly for whoever wires the mobile SDK.
- **Always HTTP 200, no 200/201 split.** Unlike `/auth/register` (always-new, 201) and `/auth/login` (always-existing, 200), `/auth/google` covers both cases in one call. Distinguishing them would mean threading an `isNewUser` flag through `GoogleAuthService` for no client-observable benefit (the response body is identical either way) — dropped for YAGNI. Always 200.
- **Separate Google OAuth client from `calendar`'s, not shared.** `AGENTS/AGENT_GUIDELINES.md` already names `GOOGLE_CALENDAR_CLIENT_ID`/`GOOGLE_CALENDAR_CLIENT_SECRET` as reserved for the `calendar` module. Original design draft assumed one shared client; corrected after checking that file — two independent clients is both doc-consistent and better credential isolation. "Easy for Malan" is now: identical config-file pattern to copy, not a shared resource to coordinate on.
