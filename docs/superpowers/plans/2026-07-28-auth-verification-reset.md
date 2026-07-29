# Auth Email Verification + Password Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish PR3 of the auth module (tracked in `PROGRESS.md` line 89 as "pending PR3") — wire the already-drafted `VerificationService` into `AuthModule`, make it actually send email (not leak the raw token back over HTTP), and expose the four `API_DESIGN.md` endpoints: `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/forgot-password`, `POST /auth/reset-password`.

**Architecture:** `VerificationService` (already drafted in `apps/api/src/modules/auth/services/verification.service.ts`) owns Redis-backed, single-use, sha256-hashed tokens for both flows (`SECURITY.md` §2.4: 24h verify / 30min reset). It currently returns `{ link }` to its caller — that must change to sending the email itself via the `EMAIL_SERVICE` DI token (`apps/api/src/modules/auth/services/email.service.ts`, already merged at 01ef3bf but never bound in `AuthModule`), so no controller response body ever carries a raw token. `AuthController` gets four new thin endpoints; `AuthService.register` gets one new call to kick off the first verification email.

**Tech Stack:** No new dependencies. Existing `nestjs-zod` DTOs, `@serendeva/types` schemas (`verifyEmailSchema`, `resetPasswordRequestSchema`, `resetPasswordSchema` already exist in `packages/types/src/user.ts`), `@nestjs/throttler`, existing `CacheService`/`PrismaService`.

## Global Constraints

- TypeScript strict, no `any`, explicit return types, no non-null `!`.
- Never log secrets or raw tokens outside `LoggerEmailService`'s dev-only stand-in.
- `forgot-password` always responds `200` regardless of whether the email exists (`SECURITY.md` §2.4, `API_DESIGN.md` line 135) — no account-existence oracle.
- `resend-verification` is rate-limited 3/hour (`SECURITY.md` §2.4 line 84) and requires a valid JWT (it acts on the caller's own account, not an email in the body).
- Error codes: reuse the two already-added exception classes in `apps/api/src/modules/auth/exceptions/auth.exceptions.ts` (`AUTH_VERIFICATION_TOKEN_INVALID`, `AUTH_RESET_TOKEN_INVALID`, both 401) — they exist in code but are missing from the `API_DESIGN.md` §12b registry table; add them there.
- Do not touch `register`'s existing behavior of issuing tokens immediately (email verify is informational, not a login gate, per `API_DESIGN.md` line 129) and do not add verification calls to `GoogleAuthService` (Google sign-in sets `isVerified: true` directly — out of scope here).
- Controllers stay thin — HTTP concerns only; all token/email logic lives in `VerificationService`.

---

### Task 1: Register the two new error codes + commit the orphaned reactivation-fix plan doc

**Files:**
- Modify: `AGENTS/API_DESIGN.md` (§12b registry table, around line 668)
- Stage only (no content change): `docs/superpowers/plans/2026-07-22-auth-reactivation-fix.md` (already-shipped work at commit `3471e16`, currently untracked — the other two plan docs in that directory are tracked, so commit it too instead of leaving it dangling)

**Interfaces:** None — docs only.

- [x] **Step 1: Add the two missing rows to the error-code registry**

In `AGENTS/API_DESIGN.md`, insert two rows right after the `AUTH_GOOGLE_TOKEN_INVALID` row (currently line 668):

```markdown
| `AUTH_GOOGLE_TOKEN_INVALID` | 401 | Google ID token invalid, expired, or unverified email |
| `AUTH_VERIFICATION_TOKEN_INVALID` | 401 | Email verification token invalid or expired |
| `AUTH_RESET_TOKEN_INVALID` | 401 | Password reset token invalid or expired |
```

- [x] **Step 2: Commit**

```bash
git add AGENTS/API_DESIGN.md docs/superpowers/plans/2026-07-22-auth-reactivation-fix.md
git commit -m "docs(auth): register verify/reset error codes, commit reactivation-fix plan"
```

---

### Task 2: Make `VerificationService` send email instead of returning the raw link

**Files:**
- Modify: `apps/api/src/modules/auth/services/verification.service.ts`
- Modify: `apps/api/src/modules/auth/__tests__/verification.service.spec.ts`

**Interfaces:**
- Consumes: `EmailService` interface + `EMAIL_SERVICE` token from `apps/api/src/modules/auth/services/email.service.ts` (`sendVerificationEmail(to, link): Promise<void>`, `sendPasswordResetEmail(to, link): Promise<void>`); `ConfigService` (`@nestjs/config`) for `app.webOrigin`, same key `AppModule`'s other config consumers use (`config.get<string>('app.webOrigin')`).
- Produces (for Task 3+): `requestEmailVerification(userId: string, email: string, ip?: string, userAgent?: string): Promise<void>` (was `Promise<{ link: string }>`), `consumeEmailVerification(email: string, token: string): Promise<void>` (unchanged), `requestPasswordReset(email: string, ip?: string, userAgent?: string): Promise<void>` (was `Promise<{ link: string } | undefined>`), `consumePasswordReset(email: string, token: string, newPassword: string): Promise<void>` (unchanged).

- [x] **Step 1: Rewrite the spec first (it will fail against the current implementation)**

Replace `apps/api/src/modules/auth/__tests__/verification.service.spec.ts` in full:

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VerificationService } from '../services/verification.service';

function makeDeps() {
  const redisStore = new Map<string, string>();
  const cache = {
    client: {
      set: vi.fn(async (k: string, v: string, ..._args: unknown[]) => {
        redisStore.set(k, v);
        return 'OK';
      }),
      get: vi.fn(async (k: string) => redisStore.get(k) ?? null),
      del: vi.fn(async (k: string) => {
        redisStore.delete(k);
        return 1;
      }),
    },
  };
  const users = new Map([
    ['usr_1', { id: 'usr_1', email: 'a@b.com', isVerified: false, passwordHash: 'old-hash' }],
  ]);
  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where: { email, id } }: { where: { email?: string; id?: string } }) =>
        email
          ? ([...users.values()].find((u) => u.email === email) ?? null)
          : (users.get(id ?? '') ?? null),
      ),
      update: vi.fn(async ({ where: { id }, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const u = users.get(id);
        if (!u) throw new Error(`test setup failed: unknown user id ${id}`);
        Object.assign(u, data);
        return u;
      }),
    },
    authEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'evt_1', ...data })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  const passwords = { hash: vi.fn(async (p: string) => `hashed:${p}`) };
  const tokens = { revokeAllForUser: vi.fn(async () => undefined) };
  const email = {
    sendVerificationEmail: vi.fn(async () => undefined),
    sendPasswordResetEmail: vi.fn(async () => undefined),
  };
  const config = { get: vi.fn(() => 'http://localhost:3000') };
  return { cache, prisma, users, passwords, tokens, email, config };
}

function extractToken(link: string): string {
  const token = new URL(link).searchParams.get('token');
  if (!token) throw new Error('test setup failed: link has no token param');
  return token;
}

describe('VerificationService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: VerificationService;

  beforeEach(() => {
    deps = makeDeps();
    service = new VerificationService(
      deps.prisma as never,
      deps.cache as never,
      deps.passwords as never,
      deps.tokens as never,
      deps.email as never,
      deps.config as never,
    );
  });

  it('should send a verification email and consume its token to mark the user verified', async () => {
    await service.requestEmailVerification('usr_1', 'a@b.com');

    expect(deps.email.sendVerificationEmail).toHaveBeenCalledTimes(1);
    const [to, link] = deps.email.sendVerificationEmail.mock.calls[0] as [string, string];
    expect(to).toBe('a@b.com');

    await service.consumeEmailVerification('a@b.com', extractToken(link));

    expect(deps.prisma.user.update).toHaveBeenCalledWith({ where: { id: 'usr_1' }, data: { isVerified: true } });
  });

  it('should reject an invalid verification token', async () => {
    await service.requestEmailVerification('usr_1', 'a@b.com');
    await expect(service.consumeEmailVerification('a@b.com', 'not-the-right-token')).rejects.toThrow();
  });

  it('should silently no-op requestPasswordReset for an unknown email (no email sent, no event logged)', async () => {
    await service.requestPasswordReset('nobody@x.com');
    expect(deps.email.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(deps.prisma.authEvent.create).not.toHaveBeenCalled();
  });

  it('should reset the password and revoke all refresh-token families on success', async () => {
    await service.requestPasswordReset('a@b.com');
    const [to, link] = deps.email.sendPasswordResetEmail.mock.calls[0] as [string, string];
    expect(to).toBe('a@b.com');

    await service.consumePasswordReset('a@b.com', extractToken(link), 'NewSecureP@ss1');

    expect(deps.prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'usr_1' },
      data: { passwordHash: 'hashed:NewSecureP@ss1' },
    });
    expect(deps.tokens.revokeAllForUser).toHaveBeenCalledWith('usr_1');
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @serendeva/api test -- verification.service.spec.ts`
Expected: FAIL — constructor arity mismatch (current `VerificationService` takes 4 args, test passes 6) and `sendVerificationEmail`/`sendPasswordResetEmail` are never called.

- [x] **Step 3: Rewrite the implementation**

Replace `apps/api/src/modules/auth/services/verification.service.ts` in full:

```typescript
import * as crypto from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AUTH_EVENT_TYPE } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { EMAIL_SERVICE, type EmailService } from './email.service';
import { InvalidVerificationTokenException, InvalidPasswordResetTokenException } from '../exceptions/auth.exceptions';

const VERIFY_TTL_SECONDS = 24 * 60 * 60;
const RESET_TTL_SECONDS = 30 * 60;

function verifyKey(userId: string): string {
  return `auth:verify:${userId}`;
}
function resetKey(userId: string): string {
  return `auth:pwreset:${userId}`;
}
function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Issues and consumes Redis-backed, single-use email-verification and password-reset
 * tokens (SECURITY.md §2.4), and sends the resulting link via the injected `EmailService`
 * port -- the raw token never leaves this service or reaches an HTTP response body.
 */
@Injectable()
export class VerificationService {
  private readonly webOrigin: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    @Inject(EMAIL_SERVICE) private readonly email: EmailService,
    config: ConfigService,
  ) {
    this.webOrigin = config.get<string>('app.webOrigin') ?? 'http://localhost:3000';
  }

  async requestEmailVerification(
    userId: string,
    email: string,
    ip?: string,
    userAgent?: string,
  ): Promise<void> {
    const token = generateToken();
    await this.cache.client.set(verifyKey(userId), hashToken(token), 'EX', VERIFY_TTL_SECONDS);
    await this.prisma.authEvent.create({
      data: { userId, type: AUTH_EVENT_TYPE.EMAIL_VERIFICATION, ip, userAgent },
    });

    const link = new URL('/verify-email', this.webOrigin);
    link.searchParams.set('email', email);
    link.searchParams.set('token', token);
    await this.email.sendVerificationEmail(email, link.toString());
  }

  /** Idempotent: a no-op (still returns normally) if the caller's account is already verified. */
  async resendEmailVerification(userId: string, ip?: string, userAgent?: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.isVerified) return;
    await this.requestEmailVerification(user.id, user.email, ip, userAgent);
  }

  async consumeEmailVerification(email: string, token: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new InvalidVerificationTokenException();

    const stored = await this.cache.client.get(verifyKey(user.id));
    if (!stored || stored !== hashToken(token)) throw new InvalidVerificationTokenException();

    await this.cache.client.del(verifyKey(user.id));
    await this.prisma.user.update({ where: { id: user.id }, data: { isVerified: true } });
    await this.prisma.authEvent.updateMany({
      where: { userId: user.id, type: AUTH_EVENT_TYPE.EMAIL_VERIFICATION, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }

  /** Always resolves without throwing -- SECURITY.md §2.4: never reveal account existence. */
  async requestPasswordReset(email: string, ip?: string, userAgent?: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return;

    const token = generateToken();
    await this.cache.client.set(resetKey(user.id), hashToken(token), 'EX', RESET_TTL_SECONDS);
    await this.prisma.authEvent.create({
      data: { userId: user.id, type: AUTH_EVENT_TYPE.PASSWORD_RESET, ip, userAgent },
    });

    const link = new URL('/reset-password', this.webOrigin);
    link.searchParams.set('email', email);
    link.searchParams.set('token', token);
    await this.email.sendPasswordResetEmail(email, link.toString());
  }

  async consumePasswordReset(email: string, token: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new InvalidPasswordResetTokenException();

    const stored = await this.cache.client.get(resetKey(user.id));
    if (!stored || stored !== hashToken(token)) throw new InvalidPasswordResetTokenException();

    await this.cache.client.del(resetKey(user.id));
    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await this.prisma.authEvent.updateMany({
      where: { userId: user.id, type: AUTH_EVENT_TYPE.PASSWORD_RESET, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.tokens.revokeAllForUser(user.id); // SECURITY.md §2.4 -- revoke all refresh-token families
  }
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @serendeva/api test -- verification.service.spec.ts`
Expected: PASS (5/5)

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/auth/services/verification.service.ts apps/api/src/modules/auth/__tests__/verification.service.spec.ts
git commit -m "feat(auth): VerificationService sends email via EmailService port, adds resendEmailVerification"
```

---

### Task 3: Wire `VerificationService` into `AuthModule` and trigger it from `register`

**Files:**
- Modify: `apps/api/src/modules/auth/auth.module.ts`
- Modify: `apps/api/src/modules/auth/services/auth.service.ts`
- Modify: `apps/api/src/modules/auth/__tests__/auth.service.spec.ts`

**Interfaces:**
- Consumes: `VerificationService.requestEmailVerification(userId, email): Promise<void>` from Task 2.
- Produces: `AuthService` constructor gains a 5th param `verification: VerificationService` (order: `prisma, passwords, tokens, cache, verification`) — Task 6's controller wiring doesn't touch `AuthService`'s constructor, so this is final for this plan.

- [x] **Step 1: Update the spec first — assert `register` triggers verification**

In `apps/api/src/modules/auth/__tests__/auth.service.spec.ts`:

Add to `makeDeps()`'s return object:

```typescript
  const verification = { requestEmailVerification: vi.fn(async () => undefined) };
  return { prisma, password, tokens, cache, verification };
```

Update the constructor call in `beforeEach`:

```typescript
    service = new AuthService(
      deps.prisma as never,
      deps.password as never,
      deps.tokens as never,
      deps.cache as never,
      deps.verification as never,
    );
```

Add a new test case in the `describe('AuthService', ...)` block:

```typescript
  it('should trigger the initial verification email on register', async () => {
    await service.register({
      email: 'verify-me@b.com',
      password: 'SecureP@ss123',
      firstName: 'A',
      lastName: 'B',
    });
    expect(deps.verification.requestEmailVerification).toHaveBeenCalledWith('usr_1', 'verify-me@b.com');
  });
```

- [x] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @serendeva/api test -- auth.service.spec.ts`
Expected: FAIL — `AuthService` constructor doesn't accept a 5th argument yet, and `requestEmailVerification` is never called.

- [x] **Step 3: Add the dependency and the call in `AuthService`**

In `apps/api/src/modules/auth/services/auth.service.ts`, add the import and constructor param:

```typescript
import { VerificationService } from './verification.service';
```

```typescript
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly cache: CacheService,
    private readonly verification: VerificationService,
  ) {}
```

In `register`, after issuing the token pair and before returning:

```typescript
  async register(input: RegisterInput): Promise<AuthResponse> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new EmailAlreadyRegisteredException();

    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.createUser(input, passwordHash);

    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    await this.verification.requestEmailVerification(user.id, user.email);
    return { user: this.toPublicUser(user), ...pair };
  }
```

- [x] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @serendeva/api test -- auth.service.spec.ts`
Expected: PASS (all cases, including the new one)

- [x] **Step 5: Wire `AuthModule`**

Replace `apps/api/src/modules/auth/auth.module.ts` in full:

```typescript
import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './services/auth.service';
import { PasswordService } from './services/password.service';
import { TokenService } from './services/token.service';
import { GoogleAuthService } from './services/google-auth.service';
import { VerificationService } from './services/verification.service';
import { EMAIL_SERVICE, LoggerEmailService } from './services/email.service';
import { JwtStrategy } from './strategies/jwt.strategy';

/** Auth module — register/login/refresh/logout, JWT (access + rotating hashed refresh), guards, email verify + password reset. */
@Module({
  imports: [PassportModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    TokenService,
    GoogleAuthService,
    VerificationService,
    { provide: EMAIL_SERVICE, useClass: LoggerEmailService },
    JwtStrategy,
  ],
  exports: [TokenService],
})
export class AuthModule {}
```

- [x] **Step 6: Run the full API test suite to catch any other DI break**

Run: `pnpm --filter @serendeva/api test`
Expected: PASS — this changes `AuthService`'s constructor arity, so watch for any other direct-instantiation test outside `auth.service.spec.ts` that would need the same update (there shouldn't be any — `google-auth.service.spec.ts` and `token.service.spec.ts` instantiate their own classes independently).

- [x] **Step 7: Commit**

```bash
git add apps/api/src/modules/auth/auth.module.ts apps/api/src/modules/auth/services/auth.service.ts apps/api/src/modules/auth/__tests__/auth.service.spec.ts
git commit -m "feat(auth): wire VerificationService + EMAIL_SERVICE into AuthModule, send verification email on register"
```

---

### Task 4: Add the three request/confirm DTOs

**Files:**
- Create: `apps/api/src/modules/auth/dto/verify-email.dto.ts`
- Create: `apps/api/src/modules/auth/dto/reset-password-request.dto.ts`
- Create: `apps/api/src/modules/auth/dto/reset-password.dto.ts`

**Interfaces:**
- Consumes: `verifyEmailSchema`, `resetPasswordRequestSchema`, `resetPasswordSchema` — all already defined in `packages/types/src/user.ts` (confirmed present, no `@serendeva/types` change needed).
- Produces: `VerifyEmailDto` (`{ email: string; token: string }`), `ResetPasswordRequestDto` (`{ email: string }`), `ResetPasswordDto` (`{ email: string; token: string; newPassword: string }`) — consumed by Task 6's controller.

- [x] **Step 1: Create the three DTO files**

`apps/api/src/modules/auth/dto/verify-email.dto.ts`:

```typescript
import { createZodDto } from 'nestjs-zod';
import { verifyEmailSchema } from '@serendeva/types';

export class VerifyEmailDto extends createZodDto(verifyEmailSchema) {}
```

`apps/api/src/modules/auth/dto/reset-password-request.dto.ts`:

```typescript
import { createZodDto } from 'nestjs-zod';
import { resetPasswordRequestSchema } from '@serendeva/types';

export class ResetPasswordRequestDto extends createZodDto(resetPasswordRequestSchema) {}
```

`apps/api/src/modules/auth/dto/reset-password.dto.ts`:

```typescript
import { createZodDto } from 'nestjs-zod';
import { resetPasswordSchema } from '@serendeva/types';

export class ResetPasswordDto extends createZodDto(resetPasswordSchema) {}
```

- [x] **Step 2: Typecheck**

Run: `pnpm --filter @serendeva/api typecheck`
Expected: clean (these files aren't imported anywhere yet, so this only catches typos in the import paths/schema names)

- [x] **Step 3: Commit**

```bash
git add apps/api/src/modules/auth/dto/verify-email.dto.ts apps/api/src/modules/auth/dto/reset-password-request.dto.ts apps/api/src/modules/auth/dto/reset-password.dto.ts
git commit -m "feat(auth): add verify-email/reset-password DTOs"
```

---

### Task 5: Add the four controller endpoints

**Files:**
- Modify: `apps/api/src/modules/auth/auth.controller.ts`

**Interfaces:**
- Consumes: `VerificationService` (Task 2/3), `VerifyEmailDto`/`ResetPasswordRequestDto`/`ResetPasswordDto` (Task 4), `JwtAuthGuard` (`apps/api/src/common/guards/jwt-auth.guard.ts`, already used elsewhere in the codebase per `CLAUDE.md`), `CurrentUser`/`AuthUser` (`apps/api/src/common/decorators/current-user.decorator.ts`).
- Produces: `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/forgot-password`, `POST /auth/reset-password` — all return `{ success: true }`, consumed by Task 6's e2e tests.

- [x] **Step 1: Add the imports and constructor param**

In `apps/api/src/modules/auth/auth.controller.ts`, add to the import block:

```typescript
import { UseGuards } from '@nestjs/common'; // already imported — just confirm it's there
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { VerificationService } from './services/verification.service';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResetPasswordRequestDto } from './dto/reset-password-request.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
```

(`UseGuards` is already imported at the top of the file for `RefreshCsrfGuard` — don't duplicate the import, just add `JwtAuthGuard` to that existing `@nestjs/common` import line instead of adding a new one.)

Update the constructor:

```typescript
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly googleAuth: GoogleAuthService,
    private readonly verification: VerificationService,
  ) {}
```

- [x] **Step 2: Add the four endpoints**

Append to the end of the `AuthController` class, before the closing brace:

```typescript
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Confirm an email address with the token from the verification email' })
  async verifyEmail(@Body() dto: VerifyEmailDto): Promise<{ success: true }> {
    await this.verification.consumeEmailVerification(dto.email, dto.token);
    return { success: true };
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } }) // SECURITY.md §2.4: 3/hour
  @ApiOperation({ summary: 'Re-send the verification email for the current account' })
  async resendVerification(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestWithCookies,
  ): Promise<{ success: true }> {
    await this.verification.resendEmailVerification(user.id, req.ip, req.get('user-agent') ?? undefined);
    return { success: true };
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Send a password reset email (always 200 -- never reveals account existence)' })
  async forgotPassword(@Body() dto: ResetPasswordRequestDto): Promise<{ success: true }> {
    await this.verification.requestPasswordReset(dto.email);
    return { success: true };
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Reset a password with the token from the reset email; revokes all sessions' })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<{ success: true }> {
    await this.verification.consumePasswordReset(dto.email, dto.token, dto.newPassword);
    return { success: true };
  }
```

- [x] **Step 3: Typecheck + lint**

Run: `pnpm --filter @serendeva/api typecheck && pnpm --filter @serendeva/api lint`
Expected: clean

- [x] **Step 4: Commit**

```bash
git add apps/api/src/modules/auth/auth.controller.ts
git commit -m "feat(auth): expose verify-email/resend-verification/forgot-password/reset-password endpoints"
```

---

### Task 6: End-to-end tests for the full verify + reset flow

**Files:**
- Create: `apps/api/test/auth-verification.e2e-spec.ts`

**Interfaces:**
- Consumes: `EMAIL_SERVICE`/`EmailService` (Task 2/3) — overridden in the test module so the test can capture the link the real service would have emailed, without needing a real mailbox.

- [x] **Step 1: Write the e2e spec**

```typescript
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { EMAIL_SERVICE, type EmailService } from '../src/modules/auth/services/email.service';

function extractToken(link: string): string {
  const token = new URL(link).searchParams.get('token');
  if (!token) throw new Error('test setup failed: captured link has no token param');
  return token;
}

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('Auth verification + password reset (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const spyEmail: EmailService = {
    sendVerificationEmail: vi.fn(async () => undefined),
    sendPasswordResetEmail: vi.fn(async () => undefined),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_SERVICE)
      .useValue(spyEmail)
      .compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready'] });
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { contains: '@e2e-verify.test' } } },
    });
    await prisma.user.deleteMany({ where: { email: { contains: '@e2e-verify.test' } } });
  });

  it('registers (sending a verification email), then confirms it via /auth/verify-email', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'verify@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    expect(spyEmail.sendVerificationEmail).toHaveBeenCalledTimes(1);
    const [to, link] = (spyEmail.sendVerificationEmail as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      string,
    ];
    expect(to).toBe('verify@e2e-verify.test');

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ email: 'verify@e2e-verify.test', token: extractToken(link) })
      .expect(200);

    const user = await prisma.user.findUnique({ where: { email: 'verify@e2e-verify.test' } });
    expect(user?.isVerified).toBe(true);
  });

  it('rejects an invalid verify-email token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'badtoken@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ email: 'badtoken@e2e-verify.test', token: 'not-the-real-token-xxxxxxxxxxxxxxxxxxxxxxxx' })
      .expect(401);
  });

  it('resends the verification email for the authenticated caller', async () => {
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'resend@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);
    const accessToken = registerRes.body.data.accessToken as string;

    await request(app.getHttpServer())
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    // Once from register, once from the explicit resend.
    expect(spyEmail.sendVerificationEmail).toHaveBeenCalledTimes(2);
  });

  it('always responds 200 for forgot-password whether or not the account exists', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@e2e-verify.test' })
      .expect(200);
    expect(spyEmail.sendPasswordResetEmail).not.toHaveBeenCalled();

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'reset@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'reset@e2e-verify.test' })
      .expect(200);
    expect(spyEmail.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it('resets the password via /auth/reset-password, revoking existing sessions and allowing login with the new password', async () => {
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'fullreset@e2e-verify.test',
        password: 'SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(201);
    const oldRefreshToken = registerRes.body.data.refreshToken as string;

    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'fullreset@e2e-verify.test' })
      .expect(200);

    const [, link] = (spyEmail.sendPasswordResetEmail as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      string,
    ];

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        email: 'fullreset@e2e-verify.test',
        token: extractToken(link),
        newPassword: 'BrandNewP@ss1',
      })
      .expect(200);

    // Old session must be dead (revokeAllForUser ran).
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefreshToken })
      .expect(401);

    // New password works.
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'fullreset@e2e-verify.test', password: 'BrandNewP@ss1' })
      .expect(200);

    // Old password no longer works.
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'fullreset@e2e-verify.test', password: 'SecureP@ss123' })
      .expect(401);
  });
});
```

- [ ] **Step 2: Run it against real Postgres + Redis**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test -- auth-verification.e2e-spec.ts
```

Expected: PASS (5/5) — **blocked in this session:** no Docker daemon available, spec typechecks/lints clean but hasn't been run against real Postgres+Redis.

- [x] **Step 3: Commit**

```bash
git add apps/api/test/auth-verification.e2e-spec.ts
git commit -m "test(auth): e2e coverage for verify-email/resend/forgot-password/reset-password"
```

---

### Task 7: Full verification, `PROGRESS.md`, final housekeeping

**Files:**
- Modify: `PROGRESS.md`

- [ ] **Step 1: Run the full suite**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test
pnpm --filter @serendeva/api typecheck
pnpm --filter @serendeva/api lint
pnpm --filter @serendeva/api build
```

Expected: all green. **Actual (2026-07-29):** unit test suite (41/41), typecheck, lint, build all green; `pnpm --filter @serendeva/api test` (full, including e2e) not run — no Docker daemon available in this session, so `docker compose up -d postgres redis` could not be executed. Re-run the full command once Docker is available before ticking `PROGRESS.md` line 89.

- [x] **Step 2: Update `PROGRESS.md`** (done with amended wording — Auth box left unticked pending the e2e run above; see actual diff, not the illustrative one below)

Change line 89 from:

```markdown
- [ ] **Auth** — register/login, JWT access + rotating hashed refresh tokens (familyId reuse detection), guards (`SECURITY.md`, `API_DESIGN.md`) — **core done** (register/login/refresh/logout live, e2e-verified on PR2 `feature/SEV-3-auth-module`); email verify + password reset pending PR3
```

to:

```markdown
- [x] **Auth** — register/login, JWT access + rotating hashed refresh tokens (familyId reuse detection), guards (`SECURITY.md`, `API_DESIGN.md`) — core (PR2), Google Sign-In + reactivation-on-login, and email verification + password reset (PR3, e2e-verified on `feature/SEV-3-auth-verification`) all live.
```

Add a new Changelog entry at the end (today is 2026-07-28):

```markdown
- **2026-07-28:** Auth — PR3 closed: email verification (`POST /auth/verify-email`, `POST /auth/resend-verification`) and password reset (`POST /auth/forgot-password`, `POST /auth/reset-password`) are now live. `VerificationService` issues Redis-backed, sha256-hashed, single-use tokens (24h verify / 30min reset, `SECURITY.md` §2.4) and sends them via the `EMAIL_SERVICE` DI port (`LoggerEmailService` in dev) rather than returning the raw link over HTTP. `AuthService.register` now triggers the first verification email; `forgot-password` always answers 200 (no account-existence oracle); `reset-password` revokes all refresh-token families on success. 5 new e2e tests (`apps/api/test/auth-verification.e2e-spec.ts`) pass against real Postgres+Redis.
```

- [ ] **Step 3: Commit**

```bash
git add PROGRESS.md
git commit -m "docs(progress): close PR3 -- email verification + password reset done"
```

---

## Self-Review

**Spec coverage:** All four `API_DESIGN.md` endpoints (`verify-email`, `resend-verification`, `forgot-password`, `reset-password`) implemented with the exact rate limits and no-oracle behavior `SECURITY.md` §2.4 and `API_DESIGN.md` specify. `register`'s existing "issues tokens immediately" behavior (line 129) is preserved — verification is fire-and-forget informational, not a login gate. Google's own `isVerified: true` path is untouched (out of scope, confirmed no code there needed changes).

**Placeholder scan:** None — every step has runnable, complete code. The one place requiring care rather than a blind diff (the existing-file edits in Tasks 3 and 5) has exact before/after context so the reader isn't guessing at surrounding code.

**Type consistency:** `VerificationService`'s four public methods return `Promise<void>` everywhere they're called (Task 3's `AuthService.register`, Task 5's four controller endpoints) — no task assumes the old `{ link }` return shape. Constructor argument order for both `VerificationService` (Task 2) and `AuthService` (Task 3) is stated once and used identically in every later reference.

**Known scope boundary:** `GoogleAuthService`'s existing-user auto-link path and its unverified-account pre-hijacking mitigation are unchanged — Google sign-in's relationship to `isVerified` was already correct before this plan and isn't part of PR3's tracked gap.
