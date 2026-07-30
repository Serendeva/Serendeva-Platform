# Auth Reactivation-on-Login Fix

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close a tracked gap (`PROGRESS.md`, flagged by the Google Sign-In final review): none of `/auth/login`, `/auth/register`, or `/auth/google` check `isActive`/`deletionRequestedAt`. Per `AGENTS/DATA_LIFECYCLE.md` §4, the correct behavior is **not** rejection — a user in the 30-day deletion grace period (`isActive: false`, `deletionRequestedAt` set) who successfully authenticates again should have the deletion **cancelled and the account reactivated**, per the spec's own words: *"Logging in again within the window cancels deletion and reactivates."*

**Architecture:** `DELETE /users/me` (the endpoint that sets `isActive: false` + `deletionRequestedAt`) belongs to the not-yet-built `user` module, not `auth` — so today no code path ever sets these fields, and this fix is currently inert/forward-compatible rather than fixing an active bug. It's still worth landing now: it's the `auth` module's own responsibility (the reactivation trigger is a login event), and building it correctly while the auth module is fresh avoids a cross-module gap later when `user`'s deletion endpoint ships.

**Tech Stack:** No new dependencies — extends existing `AuthService.login` and `GoogleAuthService`'s existing-user linking path.

## Global Constraints

- TypeScript strict, no `any`, explicit return types.
- Never log secrets — no change to logging surface here.
- Reactivation must not apply to `register` (always creates a fresh row, `isActive` defaults `true`) or to Google sign-in's *new-user* creation path (same reason) — only to flows that resolve an *existing* row.
- The reactivation write and the rest of each flow's existing writes should stay consistent with the ordering discipline established elsewhere in this module (e.g. `GoogleAuthService`'s security-write-before-link ordering) — reactivating is not itself security-sensitive in the same way, so no special crash-ordering constraint applies here, but don't reactivate speculatively before the credential (password/Google token) has already been verified as correct.

---

### Task 1: Reactivate a deletion-pending account on successful login (password + Google)

**Files:**
- Modify: `apps/api/src/modules/auth/services/auth.service.ts`
- Modify: `apps/api/src/modules/auth/services/google-auth.service.ts`
- Modify: `apps/api/src/modules/auth/__tests__/auth.service.spec.ts`
- Modify: `apps/api/src/modules/auth/__tests__/google-auth.service.spec.ts`

**Interfaces:**
- No new public methods — extends `AuthService.login`'s existing success path and `GoogleAuthService`'s `linkExistingUser` private method (both already exist and are unchanged in signature).

- [ ] **Step 1: Write the failing test for password login**

In `apps/api/src/modules/auth/__tests__/auth.service.spec.ts`, add a case to the `describe('AuthService', ...)` block (the file's `makeDeps()` mock already supports `user.update`; add `isActive`/`deletionRequestedAt` to the mock's row type if not already present — check the `users` Map's generic type and widen it the same way `passwordHash: string | null` was widened earlier in this file):

```typescript
  it('should reactivate a deletion-pending account and clear deletionRequestedAt on successful login', async () => {
    await deps.prisma.user.create({
      data: {
        email: 'pending-deletion@b.com',
        passwordHash: 'hashed:SecureP@ss123',
        firstName: 'A',
        lastName: 'B',
      },
    });
    const row = [...deps.prisma.__users.values()].find(
      (u: { email: string }) => u.email === 'pending-deletion@b.com',
    );
    Object.assign(row, { isActive: false, deletionRequestedAt: new Date() });

    const result = await service.login({ email: 'pending-deletion@b.com', password: 'SecureP@ss123' });

    expect(result.accessToken).toBe('access.jwt');
    expect(row.isActive).toBe(true);
    expect(row.deletionRequestedAt).toBeNull();
  });
```

(If `deps.prisma.__users` isn't directly exposed as a Map on the mock in this file the way it is in `google-auth.service.spec.ts`, use whatever the existing mock already exposes for direct row inspection — check the top of the file for the `makeDeps()`/`makePrismaMock()` helper's return shape before writing this test, and adapt the row-lookup accordingly without changing the mock's public shape for other tests.)

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @serendeva/api test -- auth.service.spec.ts`
Expected: FAIL — `deletionRequestedAt` stays set, `isActive` stays `false` (no reactivation logic exists yet).

- [ ] **Step 3: Implement in `AuthService.login`**

In `apps/api/src/modules/auth/services/auth.service.ts`, the `login` method currently does (after the password `valid` check passes):

```typescript
    await this.cache.client.del(LOGIN_FAIL_KEY(user.id));
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
```

Change the `user.update` call to also clear the deletion-pending state when present, in the same write (no extra round-trip):

```typescript
    await this.cache.client.del(LOGIN_FAIL_KEY(user.id));
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        ...(user.isActive ? {} : { isActive: true, deletionRequestedAt: null }),
      },
    });
```

Below that, the method currently builds the token pair and response from `user` (the pre-update row) — change it to use `updated` instead, so the returned `PublicUser`/token-pair reflects the now-reactivated state (`toPublicUser(updated)` and `issueTokenPair({ id: updated.id, role: updated.role as Role })`), not the stale pre-reactivation `user` object.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @serendeva/api test -- auth.service.spec.ts`
Expected: PASS (all cases, including the new one)

- [ ] **Step 5: Write the failing test for Google sign-in**

In `apps/api/src/modules/auth/__tests__/google-auth.service.spec.ts`, add a case mirroring the existing "does not touch passwordHash or revoke sessions when auto-linking to an already-verified account" test's structure, but for a deletion-pending account:

```typescript
  it('reactivates a deletion-pending account on Google sign-in (cancels the pending deletion)', async () => {
    prisma.__users.set('usr_deletion_pending', {
      id: 'usr_deletion_pending',
      email: 'pending@gmail.com',
      passwordHash: null,
      firstName: 'Pending',
      lastName: 'Deletion',
      role: 'CONSUMER',
      isVerified: true,
      isActive: false,
      deletionRequestedAt: new Date(),
    } as never);
    payload({ email: 'pending@gmail.com', sub: 'google-sub-pending' });

    const result = await service.signIn('valid.id.token');

    expect(result.user.id).toBe('usr_deletion_pending');
    const row = prisma.__users.get('usr_deletion_pending') as unknown as {
      isActive: boolean;
      deletionRequestedAt: Date | null;
    };
    expect(row.isActive).toBe(true);
    expect(row.deletionRequestedAt).toBeNull();
  });
```

Note: the test file's `UserRow` interface and mock `user.update`/`user.create` will need `isActive`/`deletionRequestedAt` added to their typed shape for this to compile cleanly without the `as never`/`as unknown as` casts above — prefer widening the interface and mock properly over the casts if it's a small, contained change; only fall back to the casts if widening would ripple into unrelated existing test cases in a way that's out of this task's scope.

- [ ] **Step 6: Run test to verify it fails**

Run: `pnpm --filter @serendeva/api test -- google-auth.service.spec.ts`
Expected: FAIL — no reactivation logic in `GoogleAuthService` yet.

- [ ] **Step 7: Implement in `GoogleAuthService.linkExistingUser`**

In `apps/api/src/modules/auth/services/google-auth.service.ts`, `linkExistingUser` currently has this shape (after the pre-hijacking mitigation's `if (!existingUser.isVerified)` block):

```typescript
    try {
      await this.prisma.oAuthAccount.create({ ... });
    } catch (err) {
      if (!isUniqueConstraintViolation(err)) throw err;
    }
    return user;
```

Add a reactivation step for a deletion-pending account, after the verification-mitigation block and before the `oAuthAccount.create` try/catch (so a deletion-pending-and-unverified account — an unusual but possible combination — gets both fixes applied, each independently correct regardless of the other's outcome):

```typescript
    if (!user.isActive) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { isActive: true, deletionRequestedAt: null },
      });
    }
```

Place this using `user.id` (not `existingUser.id`) since `user` may already be the post-mitigation-update row from the block above it — reactivating based on the freshest known state, not the original pre-mitigation snapshot.

- [ ] **Step 8: Run test to verify it passes**

Run: `pnpm --filter @serendeva/api test -- google-auth.service.spec.ts`
Expected: PASS (all cases, including the new one)

- [ ] **Step 9: Full verification**

```bash
docker compose up -d postgres redis
pnpm --filter @serendeva/api test
pnpm --filter @serendeva/api typecheck
pnpm --filter @serendeva/api lint
pnpm --filter @serendeva/api build
```
Expected: all green.

- [ ] **Step 10: Update `PROGRESS.md`**

Find the follow-up note added on 2026-07-21 about this exact gap (search for "isActive"/"deletionRequestedAt" in the Changelog section) and update it to reflect that it's now fixed — replace "Known follow-up (not blocking, tracked here): ..." with a short note that reactivation-on-login is now implemented for both password and Google sign-in, with today's date.

- [ ] **Step 11: Commit**

```bash
git add apps/api/src/modules/auth/services/auth.service.ts apps/api/src/modules/auth/services/google-auth.service.ts \
  apps/api/src/modules/auth/__tests__/auth.service.spec.ts apps/api/src/modules/auth/__tests__/google-auth.service.spec.ts \
  PROGRESS.md
git commit -m "feat(auth): reactivate deletion-pending accounts on successful login

Per DATA_LIFECYCLE.md §4 (\"Logging in again within the window cancels
deletion and reactivates\"), not a rejection -- closes the isActive/
deletionRequestedAt gap flagged by the Google Sign-In final review as
a tracked follow-up. Applies to password login and Google sign-in's
existing-user linking path; does not apply to register or Google's
new-user creation (both always start isActive:true)."
```

---

## Self-Review

**Spec coverage:** Implements exactly what `DATA_LIFECYCLE.md` §4 states, for both auth entrypoints that resolve an existing user (`login`, Google auto-link). Does not touch `register` (correctly out of scope — new rows always start active) or the `user` module's not-yet-built `DELETE /users/me` (correctly out of scope — this plan only closes the auth-side gap the review flagged).

**Placeholder scan:** none — every step has runnable code, with explicit guidance for the one place (test mock shape) that depends on reading the current file first rather than a blind diff, since this plan wasn't written against a frozen snapshot of those test files.

**Known limitation flagged, not silently dropped:** this fix is currently inert in production (no code sets `isActive: false` yet, since `DELETE /users/me` doesn't exist), but is correct and forward-compatible for when it lands.
