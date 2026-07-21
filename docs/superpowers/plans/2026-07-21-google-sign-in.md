# Google Sign-In Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `POST /auth/google` — sign in or register a consumer via a Google-issued ID token, reusing the existing `TokenService`/`AuthResponseDto` so the frontend treats it identically to password login. Resolves the `SECURITY.md` §2.3 "(Future)" stub. Spec: `docs/superpowers/specs/2026-07-21-google-sign-in-design.md`.

**Architecture:** A new `GoogleAuthService` verifies the ID token via `google-auth-library`'s `OAuth2Client.verifyIdToken`, then finds-or-creates the `User` via a new `OAuthAccount` identity-link table, then calls the existing `TokenService.issueTokenPair` — no new token logic. Wired into the existing `AuthController`/`AuthModule` alongside register/login/refresh/logout.

**Tech Stack:** `google-auth-library` (new dep), Prisma (`OAuthAccount` model, `User.passwordHash` nullable), the existing NestJS/nestjs-zod/Vitest stack from the auth module.

## Global Constraints

- **Layering:** controller → service → repository; controllers are HTTP-only, no direct Prisma calls in controllers (`CLAUDE.md`).
- **No cross-app imports**; shared types live only in `@serendeva/types` (`CLAUDE.md`).
- **TypeScript strict**, no `any` (use `unknown` + narrow), no non-null `!`, `const` objects instead of TS `enum`, explicit return types on public functions, `readonly` where possible (`CLAUDE.md`).
- **Validation:** Zod schemas in `@serendeva/types`, DTO classes via `nestjs-zod`'s `createZodDto` (`TECH_STACK.md`).
- **Standard response envelope:** success `{ success: true, data, meta? }` — already applied by `TransformInterceptor`; services return plain data.
- **Never log secrets** — this plan explicitly closes a gap: `req.body.idToken` isn't covered by the existing pino `redact` list's `'*.token'` wildcard (exact-key match, not substring).
- **Rate limiting:** auth endpoints 5 req/min (`SECURITY.md` §5.2).
- **Commits:** Conventional Commits (commitlint-enforced). PRs ≤ 400 changed lines. Task 1 finishes and merges the original plan's PR1 tail + PR2 as their own PR(s) to `develop` first; Tasks 2-10 (Google Sign-In itself) then happen on a **fresh branch** re-cut from `develop`, as their own PR (~250 lines excluding the generated migration) — see Task 1 Step 3.
- **`OAuthAccount` is not `CalendarConnection`** — the latter (calendar-module, Malan's) stores encrypted calendar-access tokens; this plan's table stores only an identity link, never a token.
- **Separate Google OAuth client from `calendar`'s** — `GOOGLE_CLIENT_ID` here, `GOOGLE_CALENDAR_CLIENT_ID`/`SECRET` (already reserved in `AGENT_GUIDELINES.md`) stays Malan's.

---

## Task 1: Prerequisite — finish PR1 tail + PR2 of the existing auth-module plan

This plan's every later task assumes `AuthController`, `AuthService`, `AuthModule` wiring, and `nestjs-zod` adoption already exist. They don't yet — only PR1 Tasks 1-4 (schema, `PasswordService`, shared types, `TokenService`) are done. Tasks 5-9 are already fully specified with complete code in `docs/superpowers/plans/2026-07-20-auth-module.md` (PR1's Task 5, all of PR2) — this task is a gate, not new design.

**Files:** none new to this plan — see the referenced plan for exact paths.

- [ ] **Step 1: Execute Tasks 5-9 of `docs/superpowers/plans/2026-07-20-auth-module.md`**

Use `superpowers:executing-plans` or `superpowers:subagent-driven-development` against that file, starting at Task 5 ("`JwtStrategy` + wire `AuthModule` providers") through Task 9 ("`AuthController` + wire into `AuthModule` + e2e tests"). This delivers: `strategies/jwt.strategy.ts`, `nestjs-zod` adopted in `main.ts` (dead `zod-validation.pipe.ts` deleted), `services/auth.service.ts`, `dto/{register,login,refresh,auth-response}.dto.ts`, `utils/refresh-cookie.util.ts`, `guards/refresh-csrf.guard.ts`, `auth.controller.ts`, `apps/api/test/auth.e2e-spec.ts`, and a fully wired `auth.module.ts`.

- [ ] **Step 2: Verify the prerequisite is complete**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test
pnpm --filter @serendeva/api typecheck
pnpm --filter @serendeva/api build
```
Expected: all green. Also confirm these files now exist:
```bash
test -f apps/api/src/modules/auth/auth.controller.ts && \
test -f apps/api/src/modules/auth/services/auth.service.ts && \
test -f apps/api/src/modules/auth/strategies/jwt.strategy.ts && \
echo "prerequisite satisfied"
```

Do not proceed to Step 3 until this passes.

- [ ] **Step 3: Merge PR1-tail + PR2 to `develop`, then re-cut a branch for Google Sign-In**

Per the 400-line PR cap (confirmed with Dimath — see Global Constraints), the work from Step 1 lands on `develop` as its own PR before Google Sign-In starts, exactly as the original plan's "End of PR1"/"End of PR2" markers describe:

```bash
git push origin feature/SEV-3-auth-module
gh pr create --base develop --head feature/SEV-3-auth-module \
  --title "feat(auth): password hashing + token rotation + JWT strategy + register/login/refresh/logout (PR1+PR2/3)" \
  --body "Completes PR1 tail (JwtStrategy) and PR2 (AuthController) of docs/superpowers/plans/2026-07-20-auth-module.md. PR3 (email verify/reset) and Google Sign-In are separate follow-ups."
```

After that PR is reviewed and merged:

```bash
git checkout develop
git pull origin develop
git checkout -b feature/SEV-3-google-sign-in
```

All remaining tasks in this plan (2-10) happen on `feature/SEV-3-google-sign-in`, not on `feature/SEV-3-auth-module`.

---

## Task 2: `google-auth-library` dependency + `google.config.ts`

**Files:**
- Modify: `apps/api/package.json`
- Create: `apps/api/src/config/google.config.ts`
- Modify: `apps/api/src/config/config.module.ts`
- Modify: `apps/api/.env.example`
- Modify: `AGENTS/AGENT_GUIDELINES.md`

**Interfaces:**
- Produces: `googleConfig` (Nest `ConfigFactory`, namespace `'google'`, key `clientId: string`), readable as `config.get<string>('google.clientId')`.

- [ ] **Step 1: Add the dependency**

```bash
pnpm --filter @serendeva/api add google-auth-library
```

- [ ] **Step 2: Write the config file**

```typescript
// apps/api/src/config/google.config.ts
import { registerAs } from '@nestjs/config';

export const googleConfig = registerAs('google', () => ({
  clientId: process.env.GOOGLE_CLIENT_ID ?? '',
}));
```

- [ ] **Step 3: Register it**

In `apps/api/src/config/config.module.ts`, add the import and load entry:

```typescript
import { Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { appConfig } from './app.config';
import { databaseConfig } from './database.config';
import { googleConfig } from './google.config';
import { jwtConfig } from './jwt.config';
import { redisConfig } from './redis.config';
import { storageConfig } from './storage.config';

@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [appConfig, databaseConfig, redisConfig, storageConfig, jwtConfig, googleConfig],
    }),
  ],
})
export class ConfigModule {}
```

- [ ] **Step 4: Add the env var**

In `apps/api/.env.example`, after the `JWT_*` block, add:
```
# Google Sign-In (separate OAuth client from GOOGLE_CALENDAR_CLIENT_ID below — see AGENT_GUIDELINES.md)
GOOGLE_CLIENT_ID=
```

- [ ] **Step 5: Document the env var**

In `AGENTS/AGENT_GUIDELINES.md`, find the existing block:
```
# External APIs
OPENWEATHER_API_KEY=...
GOOGLE_CALENDAR_CLIENT_ID=...
GOOGLE_CALENDAR_CLIENT_SECRET=...
```
Change to:
```
# Auth — Google Sign-In (auth module; separate OAuth client from Calendar's below)
GOOGLE_CLIENT_ID=...

# External APIs
OPENWEATHER_API_KEY=...
GOOGLE_CALENDAR_CLIENT_ID=...
GOOGLE_CALENDAR_CLIENT_SECRET=...
```

- [ ] **Step 6: Typecheck**

Run: `pnpm --filter @serendeva/api typecheck`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/config/google.config.ts \
  apps/api/src/config/config.module.ts apps/api/.env.example AGENTS/AGENT_GUIDELINES.md
git commit -m "chore(auth): add google-auth-library dep + google.config.ts"
```

---

## Task 3: `AuthService.login` — guard against a null `passwordHash` (lands *before* the schema migration)

This must land before Task 4 makes `passwordHash` nullable in Postgres, not after — `AuthService.login` (built in Task 1's prerequisite) already calls `this.passwords.verify(user.passwordHash, …)`, which takes `hash: string`. If the column goes nullable first, `verify` receives `string | null` and Task 4's typecheck step fails (TS2345) with no guard yet in place to narrow it. Landing the guard first, while the column is still `string`, means Task 4's later typecheck sees the guard already narrowing `user.passwordHash` to `string` by the time `verify` is called — no broken intermediate state.

**Files:**
- Modify: `apps/api/src/modules/auth/services/auth.service.ts`
- Modify: `apps/api/src/modules/auth/__tests__/auth.service.spec.ts`

**Interfaces:**
- Consumes: existing `AuthService` from Task 1's prerequisite (original plan's Task 7).

- [ ] **Step 1: Widen the mock's type and write a failing, discriminating test**

In `apps/api/src/modules/auth/__tests__/auth.service.spec.ts`, find the `makeDeps` function's `users` map declaration:
```typescript
  const users = new Map<string, { id: string; email: string; passwordHash: string; firstName: string; lastName: string; role: string; isVerified: boolean; isActive: boolean }>();
```
Change `passwordHash: string` to `passwordHash: string | null` (this is a hand-rolled mock type, independent of the real Prisma column — safe to widen now, ahead of Task 4's real migration):
```typescript
  const users = new Map<string, { id: string; email: string; passwordHash: string | null; firstName: string; lastName: string; role: string; isVerified: boolean; isActive: boolean }>();
```

Also widen the `prisma.user.create` mock's inline parameter type right below it, from `passwordHash: string` to `passwordHash: string | null`:
```typescript
      create: vi.fn(async ({ data }: { data: { email: string; passwordHash: string | null; firstName: string; lastName: string } }) => {
```

Then add a new case to the existing `describe('AuthService', ...)` block (after the "reject login with wrong password" test). Assert on `deps.password.verify` directly, not just the thrown exception — the mock's `verify(hash, p)` implementation (`hash === \`hashed:${p}\``) returns `false` for a `null` hash anyway, so an exception-only assertion would pass even with no guard at all. Asserting `verify` was never called is what actually fails without the guard and passes with it:

```typescript
  it('should reject login for a Google-only user (null passwordHash) without calling password.verify', async () => {
    await deps.prisma.user.create({
      data: { email: 'google-only@b.com', passwordHash: null, firstName: 'G', lastName: 'U' },
    });
    await expect(service.login({ email: 'google-only@b.com', password: 'whatever1' })).rejects.toThrow(
      InvalidCredentialsException,
    );
    expect(deps.password.verify).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @serendeva/api test -- auth.service.spec.ts`
Expected: FAIL — `deps.password.verify` **was** called (with `hash: null`), so `expect(...).not.toHaveBeenCalled()` fails. This is the real risk: the production `PasswordService.verify` calls `argon2.verify(null, …)`, which throws — an unhandled 500, not a clean 401.

- [ ] **Step 3: Add the guard**

In `apps/api/src/modules/auth/services/auth.service.ts`, in the `login` method, add the null-check immediately after the existing `if (!user) throw new InvalidCredentialsException();` line and before `await this.enforceBackoff(user.id);`:

```typescript
    if (!user.passwordHash) throw new InvalidCredentialsException();
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @serendeva/api test -- auth.service.spec.ts`
Expected: PASS (all cases, including the new one)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/auth/services/auth.service.ts apps/api/src/modules/auth/__tests__/auth.service.spec.ts
git commit -m "fix(auth): reject password login for Google-only (null passwordHash) users"
```

---

## Task 4: Prisma `OAuthAccount` model + nullable `User.passwordHash`

**Files:**
- Modify: `packages/database/prisma/schema.prisma`
- Modify: `AGENTS/DATABASE_SCHEMA.md`

**Interfaces:**
- Produces: Prisma model `OAuthAccount { id, provider, providerAccountId, userId, createdAt }`, `User.oauthAccounts: OAuthAccount[]`, `User.passwordHash: String?` (was `String`).

- [ ] **Step 1: Make `passwordHash` nullable**

In `packages/database/prisma/schema.prisma`, in `model User`, change:
```prisma
  passwordHash  String
```
to:
```prisma
  passwordHash  String?   // null for Google-only accounts — AuthService.login must guard this before PasswordService.verify
```

- [ ] **Step 2: Add the `oauthAccounts` relation**

In the same `model User`, right after `authEvents       AuthEvent[]`, add:
```prisma
  oauthAccounts    OAuthAccount[]
```

- [ ] **Step 3: Add the `OAuthAccount` model**

Right after `model AuthEvent { ... }`'s closing `}` in `packages/database/prisma/schema.prisma`, insert:

```prisma
/// Identity link for OAuth sign-in (Google now, Apple later per SECURITY.md §2.3).
/// Stores no tokens — the ID token is verified once and discarded. NOT the
/// same thing as CalendarConnection (calendar module), which stores
/// long-lived encrypted calendar-access tokens for a completely separate
/// OAuth client and purpose.
model OAuthAccount {
  id                String   @id @default(cuid())
  provider          String   // "google" (future: "apple")
  providerAccountId String   // Google's `sub` claim
  userId            String
  createdAt         DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
  @@unique([userId, provider])
  @@map("oauth_accounts")
}
```

- [ ] **Step 4: Run the migration**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/database exec prisma migrate dev --name add_oauth_account_nullable_password
```
Expected: migration applies cleanly, prints `Your database is now in sync with your schema.`

- [ ] **Step 5: Document in `DATABASE_SCHEMA.md`**

In `AGENTS/DATABASE_SCHEMA.md`, find the `model AuthEvent { ... }` block and insert the same `OAuthAccount` model block (from Step 3, including its `///` comment) directly after it, mirroring the file's existing pattern of embedding the live schema inline. Also find the `User` model's `passwordHash  String` line in this doc and update it to `passwordHash  String?` with the same inline comment from Step 1.

- [ ] **Step 6: Regenerate the Prisma client and typecheck**

```bash
pnpm db:generate
pnpm --filter @serendeva/api typecheck
```
Expected: no errors. `AuthService.login`'s guard (Task 3, already landed at this point) narrows `user.passwordHash` to `string` before it reaches `PasswordService.verify`, so the widened `string | null` column doesn't break that call site.

- [ ] **Step 7: Commit**

```bash
git add packages/database/prisma/schema.prisma packages/database/prisma/migrations AGENTS/DATABASE_SCHEMA.md
git commit -m "feat(db): add OAuthAccount model, make User.passwordHash nullable"
```

---

## Task 5: Shared type — `googleAuthSchema`

**Files:**
- Modify: `packages/types/src/user.ts`

**Interfaces:**
- Produces: `googleAuthSchema` / `GoogleAuthInput`.

- [ ] **Step 1: Add the schema**

At the bottom of `packages/types/src/user.ts`, after the existing `authResponseSchema`/`AuthResponse` block, add:

```typescript
export const googleAuthSchema = z
  .object({
    idToken: z.string().min(20),
  })
  .strict();
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @serendeva/types build`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add packages/types/src/user.ts
git commit -m "feat(types): add googleAuthSchema for POST /auth/google"
```

---

## Task 6: `InvalidGoogleTokenException`

**Files:**
- Modify: `apps/api/src/modules/auth/exceptions/auth.exceptions.ts`

**Interfaces:**
- Produces: `class InvalidGoogleTokenException extends UnauthorizedException`.

- [ ] **Step 1: Add the exception**

In `apps/api/src/modules/auth/exceptions/auth.exceptions.ts`, add after `InvalidRefreshTokenException`:

```typescript
export class InvalidGoogleTokenException extends UnauthorizedException {
  constructor() {
    super('Google sign-in failed: invalid or unverified token.');
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @serendeva/api typecheck`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/auth/exceptions/auth.exceptions.ts
git commit -m "feat(auth): add InvalidGoogleTokenException"
```

---

## Task 7: `GoogleAuthService` — verify, find-or-create, issue tokens

**Files:**
- Create: `apps/api/src/modules/auth/services/google-auth.service.ts`
- Test: `apps/api/src/modules/auth/__tests__/google-auth.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (`prisma.oAuthAccount.findUnique/create`, `prisma.user.findUnique/update`, `prisma.$transaction`), `TokenService.issueTokenPair` (Task 4 of the original plan, already exists), `ConfigService` (`google.clientId`), `InvalidGoogleTokenException` (Task 6).
- Produces:
  ```typescript
  interface GoogleAuthResult {
    readonly user: { id: string; email: string; firstName: string; lastName: string; role: Role; isVerified: boolean };
    readonly accessToken: string;
    readonly refreshToken: string;
  }
  class GoogleAuthService {
    signIn(idToken: string): Promise<GoogleAuthResult>; // throws InvalidGoogleTokenException
  }
  ```

- [ ] **Step 1: Write the failing test**

```typescript
// apps/api/src/modules/auth/__tests__/google-auth.service.spec.ts
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleAuthService } from '../services/google-auth.service';
import { TokenService } from '../services/token.service';
import { InvalidGoogleTokenException } from '../exceptions/auth.exceptions';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';

const verifyIdToken = vi.fn();

vi.mock('google-auth-library', () => ({
  OAuth2Client: vi.fn().mockImplementation(() => ({ verifyIdToken })),
}));

function makeConfig(): ConfigService {
  return { get: (key: string) => (key === 'google.clientId' ? 'test-client-id' : undefined) } as unknown as ConfigService;
}

interface UserRow {
  id: string;
  email: string;
  passwordHash: string | null;
  firstName: string;
  lastName: string;
  role: string;
  isVerified: boolean;
}

function makePrismaMock() {
  const users = new Map<string, UserRow>();
  const links = new Map<string, { provider: string; providerAccountId: string; userId: string }>();
  let seq = 0;

  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where: { email } }: { where: { email: string } }) =>
        [...users.values()].find((u) => u.email === email) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Omit<UserRow, 'id' | 'role'> & { role?: string } }) => {
        const row: UserRow = { id: `usr_${++seq}`, role: 'CONSUMER', ...data };
        users.set(row.id, row);
        return row;
      }),
      update: vi.fn(async ({ where: { id }, data }: { where: { id: string }; data: Partial<UserRow> }) => {
        const row = users.get(id);
        if (!row) throw new Error('not found');
        Object.assign(row, data);
        return row;
      }),
    },
    oAuthAccount: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { provider_providerAccountId: { provider: string; providerAccountId: string } };
        }) => {
          const key = `${where.provider_providerAccountId.provider}:${where.provider_providerAccountId.providerAccountId}`;
          const link = links.get(key);
          if (!link) return null;
          return { ...link, user: users.get(link.userId) };
        },
      ),
      create: vi.fn(
        async ({ data }: { data: { provider: string; providerAccountId: string; userId: string } }) => {
          links.set(`${data.provider}:${data.providerAccountId}`, data);
          return { id: `link_${++seq}`, createdAt: new Date(), ...data };
        },
      ),
    },
    $transaction: vi.fn(async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)),
    __users: users,
    __links: links,
  };
  return prisma;
}

describe('GoogleAuthService', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let tokens: TokenService;
  let service: GoogleAuthService;

  beforeEach(() => {
    verifyIdToken.mockReset();
    prisma = makePrismaMock();
    tokens = { issueTokenPair: vi.fn(async () => ({ accessToken: 'access.jwt', refreshToken: 'refresh.jwt' })) } as unknown as TokenService;
    service = new GoogleAuthService(prisma as unknown as PrismaService, tokens, makeConfig());
  });

  function payload(overrides: Record<string, unknown> = {}): void {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-1',
        email: 'new@gmail.com',
        email_verified: true,
        given_name: 'Dimath',
        family_name: 'J',
        ...overrides,
      }),
    });
  }

  it('creates a new user on first sign-in', async () => {
    payload();
    const result = await service.signIn('valid.id.token');
    expect(result.user.email).toBe('new@gmail.com');
    expect(result.user.isVerified).toBe(true);
    expect(result.accessToken).toBe('access.jwt');
    expect(prisma.__users.size).toBe(1);
    expect(prisma.__links.size).toBe(1);
  });

  it('auto-links to an existing password user with a matching verified email', async () => {
    prisma.__users.set('usr_existing', {
      id: 'usr_existing',
      email: 'existing@gmail.com',
      passwordHash: 'hashed:something',
      firstName: 'Old',
      lastName: 'Name',
      role: 'CONSUMER',
      isVerified: false,
    });
    payload({ email: 'existing@gmail.com', sub: 'google-sub-2' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_existing');
    expect(result.user.isVerified).toBe(true);
    expect(prisma.__links.size).toBe(1);
  });

  it('resolves via the existing OAuthAccount on repeat sign-in without duplicating rows', async () => {
    payload();
    await service.signIn('valid.id.token');
    expect(prisma.__users.size).toBe(1);

    await service.signIn('valid.id.token');
    expect(prisma.__users.size).toBe(1);
    expect(prisma.__links.size).toBe(1);
  });

  it('rejects an unverified email', async () => {
    payload({ email_verified: false });
    await expect(service.signIn('valid.id.token')).rejects.toThrow(InvalidGoogleTokenException);
  });

  it('rejects a token that fails verification', async () => {
    verifyIdToken.mockRejectedValue(new Error('bad signature'));
    await expect(service.signIn('garbage')).rejects.toThrow(InvalidGoogleTokenException);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @serendeva/api test -- google-auth.service.spec.ts`
Expected: FAIL — `Cannot find module '../services/google-auth.service'`

- [ ] **Step 3: Implement**

```typescript
// apps/api/src/modules/auth/services/google-auth.service.ts
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import type { Role } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { TokenService } from './token.service';
import { InvalidGoogleTokenException } from '../exceptions/auth.exceptions';

const GOOGLE_PROVIDER = 'google';

interface GooglePayload {
  readonly sub: string;
  readonly email: string;
  readonly givenName: string;
  readonly familyName: string;
}

interface UserRow {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: string;
  readonly isVerified: boolean;
}

export interface GoogleAuthResult {
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly role: Role;
    readonly isVerified: boolean;
  };
  readonly accessToken: string;
  readonly refreshToken: string;
}

/** Verifies a Google ID token, finds-or-creates the user, issues our own token pair (SECURITY.md §2.3). */
@Injectable()
export class GoogleAuthService {
  private readonly client: OAuth2Client;
  private readonly clientId: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    config: ConfigService,
  ) {
    this.clientId = config.get<string>('google.clientId') ?? '';
    this.client = new OAuth2Client(this.clientId);
  }

  async signIn(idToken: string): Promise<GoogleAuthResult> {
    const payload = await this.verify(idToken);

    const existingLink = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: payload.sub },
      },
      include: { user: true },
    });

    const user = existingLink?.user ?? (await this.linkOrCreateUser(payload));

    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    return { ...pair, user: this.toPublicUser(user) };
  }

  private async verify(idToken: string): Promise<GooglePayload> {
    let payload: TokenPayload | undefined;
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience: this.clientId });
      payload = ticket.getPayload();
    } catch {
      throw new InvalidGoogleTokenException();
    }

    if (!payload || payload.email_verified !== true || !payload.email) {
      throw new InvalidGoogleTokenException();
    }

    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      givenName: payload.given_name ?? '',
      familyName: payload.family_name ?? '',
    };
  }

  private async linkOrCreateUser(payload: GooglePayload): Promise<UserRow> {
    const existingUser = await this.prisma.user.findUnique({ where: { email: payload.email } });

    if (existingUser) {
      await this.prisma.oAuthAccount.create({
        data: { provider: GOOGLE_PROVIDER, providerAccountId: payload.sub, userId: existingUser.id },
      });
      if (!existingUser.isVerified) {
        return this.prisma.user.update({ where: { id: existingUser.id }, data: { isVerified: true } });
      }
      return existingUser;
    }

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: payload.email,
          passwordHash: null,
          firstName: payload.givenName || 'Google',
          lastName: payload.familyName || 'User',
          isVerified: true,
        },
      });
      await tx.oAuthAccount.create({
        data: { provider: GOOGLE_PROVIDER, providerAccountId: payload.sub, userId: user.id },
      });
      return user;
    });
  }

  private toPublicUser(user: UserRow): GoogleAuthResult['user'] {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role as Role,
      isVerified: user.isVerified,
    };
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @serendeva/api test -- google-auth.service.spec.ts`
Expected: PASS (5/5)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/auth/services/google-auth.service.ts apps/api/src/modules/auth/__tests__/google-auth.service.spec.ts
git commit -m "feat(auth): add GoogleAuthService (verify, find-or-create, issue tokens)"
```

---

## Task 8: Wire `POST /auth/google` into `AuthController` + redact `idToken`

**Files:**
- Create: `apps/api/src/modules/auth/dto/google-auth.dto.ts`
- Modify: `apps/api/src/modules/auth/auth.controller.ts`
- Modify: `apps/api/src/modules/auth/auth.module.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `GoogleAuthService.signIn` (Task 7), `googleAuthSchema` (Task 5).

- [ ] **Step 1: DTO**

```typescript
// apps/api/src/modules/auth/dto/google-auth.dto.ts
import { createZodDto } from 'nestjs-zod';
import { googleAuthSchema } from '@serendeva/types';

export class GoogleAuthDto extends createZodDto(googleAuthSchema) {}
```

- [ ] **Step 2: Add the controller method**

In `apps/api/src/modules/auth/auth.controller.ts`, add the import:
```typescript
import { GoogleAuthDto } from './dto/google-auth.dto';
import { GoogleAuthService } from './services/google-auth.service';
```
Add `googleAuth: GoogleAuthService` to the constructor:
```typescript
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly googleAuth: GoogleAuthService,
  ) {}
```
Add the new endpoint, placed after `login` and before `refresh`:
```typescript
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in or register via a Google ID token' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  async google(
    @Body() dto: GoogleAuthDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.googleAuth.signIn(dto.idToken);
    setRefreshCookie(res, result.refreshToken, this.tokens.refreshTokenTtlSeconds);
    return result;
  }
```

- [ ] **Step 3: Wire the module**

In `apps/api/src/modules/auth/auth.module.ts`, add the import and provider:
```typescript
import { GoogleAuthService } from './services/google-auth.service';
```
```typescript
  providers: [AuthService, PasswordService, TokenService, GoogleAuthService, JwtStrategy],
```

- [ ] **Step 4: Close the idToken logging gap**

In `apps/api/src/app.module.ts`, in the `LoggerModule.forRoot` `redact` array, add `'req.body.idToken'` next to the existing `'req.body.password'`:
```typescript
        redact: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.body.password',
          'req.body.passwordHash',
          'req.body.idToken',
          '*.password',
          '*.token',
        ],
```

- [ ] **Step 5: Write the e2e test**

Append to `apps/api/test/auth.e2e-spec.ts`, inside the existing `describe('Auth (e2e)', ...)` block:

```typescript
  it('rejects an invalid Google ID token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ idToken: 'not-a-real-google-id-token-xxxxxxxxxxxxxxxxxxxx' })
      .expect(401);

    expect(res.body.success).toBe(false);
  });
```

(A happy-path e2e against a real Google-signed token isn't feasible in CI without live Google credentials — the unit-level coverage in `google-auth.service.spec.ts` (Task 7) already covers the find-or-create/auto-link logic with a mocked verifier. This e2e case only proves the route is wired and a bad token is correctly rejected end-to-end.)

- [ ] **Step 6: Run the full test + typecheck + lint suite**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test
pnpm --filter @serendeva/api typecheck
pnpm --filter @serendeva/api lint
```
Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/auth/dto/google-auth.dto.ts apps/api/src/modules/auth/auth.controller.ts \
  apps/api/src/modules/auth/auth.module.ts apps/api/src/app.module.ts apps/api/test/auth.e2e-spec.ts
git commit -m "feat(auth): wire POST /auth/google into AuthController, redact idToken from logs"
```

---

## Task 9: Docs — `API_DESIGN.md`, `SECURITY.md`, `PROGRESS.md`

**Files:**
- Modify: `AGENTS/API_DESIGN.md`
- Modify: `AGENTS/SECURITY.md`
- Modify: `PROGRESS.md`

- [ ] **Step 1: `API_DESIGN.md` — add the endpoint**

In `AGENTS/API_DESIGN.md` §2 (Authentication Endpoints), add after the `POST /auth/register` block and before `### POST /auth/login`:

```markdown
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
```

In §12 (Error Codes), add after the `AUTH_REFRESH_TOKEN_INVALID` row:
```markdown
| `AUTH_GOOGLE_TOKEN_INVALID` | 401 | Google ID token invalid, expired, or unverified email |
```

- [ ] **Step 2: `SECURITY.md` — replace the "(Future)" stub**

In `AGENTS/SECURITY.md`, replace the entire `### 2.3 OAuth 2.0 Social Login (Future)` section with:

```markdown
### 2.3 OAuth 2.0 Social Login

**Google Sign-In (implemented).** Client-side (mobile native SDK / web Google Identity Services) obtains a Google ID token; `POST /auth/google` verifies it server-side via `google-auth-library`'s `OAuth2Client.verifyIdToken` (checks signature, issuer, audience, expiry) — no authorization-code redirect flow, no callback URI. Rejects if `email_verified !== true`. On success: finds-or-creates the `User` via the `OAuthAccount` identity-link table (keyed by `provider` + Google's `sub` claim), auto-links to an existing password account on matching verified email (setting `isVerified: true`), and issues the normal JWT pair via the same `TokenService` password login uses. Uses its own Google OAuth client (`GOOGLE_CLIENT_ID`) — separate from the `calendar` module's `GOOGLE_CALENDAR_CLIENT_ID`/`SECRET`, for credential blast-radius isolation.

**Mobile integration note:** `verifyIdToken` checks the token's `aud` claim against a single `GOOGLE_CLIENT_ID` (this backend's web/server client). Native Google Sign-In on Android/iOS must be configured with that same ID as their `serverClientId` (Android) / server client ID (iOS) so the ID token they hand to the app carries this backend's client ID as its audience, not a separate mobile-specific client ID — otherwise every mobile sign-in is rejected. This is a client-side (`apps/mobile`) configuration requirement, not a backend code change, but it's easy to get wrong and nothing server-side will catch a mismatch until a real device tests it.

**Apple Sign-In (still Future)** — required for iOS App Store distribution, not yet implemented. Same `OAuthAccount` table (provider: `"apple"`) is expected to extend to it without a further schema migration.
```

- [ ] **Step 3: `PROGRESS.md` — Changelog line**

Add a dated line to `PROGRESS.md`'s Changelog section (find the existing Changelog list and append, don't reorder prior entries):
```markdown
- 2026-07-21: Auth — Google Sign-In (`POST /auth/google`) added: OAuthAccount identity-link model, auto-link on verified email, nullable User.passwordHash. Verification/reset flows (PR3 of the original auth-module plan) still pending.
```

- [ ] **Step 4: Commit**

```bash
git add AGENTS/API_DESIGN.md AGENTS/SECURITY.md PROGRESS.md
git commit -m "docs(auth): document POST /auth/google, resolve SECURITY.md §2.3 Future stub"
```

---

## Task 10: Final verification + push

**Files:** none (verification only).

- [ ] **Step 1: Full suite**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test
pnpm --filter @serendeva/api typecheck
pnpm --filter @serendeva/api build
pnpm --filter @serendeva/api lint
pnpm --filter @serendeva/types build
```
Expected: all green.

- [ ] **Step 2: Confirm no secrets logged**

```bash
grep -rn "idToken" apps/api/src/app.module.ts
```
Expected: one match, inside the `redact` array (Task 8 Step 4).

- [ ] **Step 3: Push**

```bash
git push -u origin feature/SEV-3-google-sign-in
```

(Confirm with Dimath before pushing, per standing repo convention. Open the PR to `develop` separately once confirmed — same pattern as Task 1 Step 3.)
