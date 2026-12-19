# Password policy: length 10 and a common-password screen

- **Decision ID:** D-1 (engineering audit, 2026-12-15)
- **Status:** accepted (owner approved 2026-12-15)
- **Date:** 2026-12-15
- **Repositories:** Platform only (API, shared types, web, mobile). No change to the cross-repo contract.

## Context

`packages/types/src/user.ts` accepted any password of 8 to 128 characters, and nothing else. During the audit `12345678` registered and signed in on the web, and the mobile app uses the same rule ("At least 8 characters"). Argon2id (`SECURITY.md` §2.2), the 5-a-minute sign-in throttle and per-account backoff slow down guessing, but they do not stop a person choosing a password that is guessed in the first few tries. The vendor portal will hold API keys, so account takeover costs more there than for a consumer.

## Problem

Choose a rule that blocks the weakest passwords without sending password hashes to a third party, adding a dependency, locking out existing accounts, or putting a word list into the mobile bundle.

## Options considered

| Option | For | Against |
|---|---|---|
| A. Keep 8 to 128 | nothing to do | `12345678` and `password` pass |
| B. Composition rules (a capital, a digit, a symbol) | familiar | pushes people to `Password1!`; NIST 800-63B advises against it |
| C. Length 10 plus a bundled list of common passwords, checked in the API | no dependency, no network call, no list in the mobile bundle, explains itself to the user | a short list is not a breach corpus |
| D. Call a breach service (Have I Been Pwned range lookup) | covers real leaked passwords | an outside call on every sign-up, a hash prefix leaves the platform, a new failure mode on the sign-up path |
| E. Add `zxcvbn` | estimates strength | a new dependency (ask first), large, still a guess |

## Decision

Option C. A new password is **10 to 128 characters** (`PASSWORD_MIN_LENGTH`, `PASSWORD_MAX_LENGTH` in `@serendeva/types`) and the API refuses one that is on the bundled list, is a single repeated character, is a straight digit or letter run, or contains the product name (case-insensitive). The refusal is `400 PASSWORD_TOO_COMMON`. It is checked first in register, change and reset, before any lookup, hashing or spending of a reset link. Sign-in keeps `min(1)`.

## Reasons

- Blocks the choices an attacker tries first, with no new dependency and no data leaving the platform.
- The list stays in the API only, so it never ships in the mobile app.
- A rejected reset password leaves the single-use link usable.
- Existing accounts are untouched: only a *new* password is held to the rule.
- The code is the same function for all three flows, so they cannot drift.

## Consequences

- The list is a screen for lazy passwords, not a breach check. If the team wants breach screening, option D is its own decision (privacy review first).
- Clients show "Use at least 10 characters." from the shared constant, and map `PASSWORD_TOO_COMMON` to "That password is too easy to guess. Choose a different one."
- An old client that still enforces 8 will send 8 to 9 characters and get `400 VALIDATION_ERROR` from the shared schema; there is no migration step for stored passwords.

## Implementation plan (done in this change)

1. `PASSWORD_MIN_LENGTH = 10` in `packages/types/src/user.ts`, used by all three schemas.
2. `apps/api/src/modules/auth/password-policy.ts`, `password-blocklist.ts`, `PasswordTooCommonException`; called first in `register`, `PasswordChangeService.change` and `consumePasswordReset`.
3. Web `minLength`, mobile validation messages, register placeholder, change-password text, and the new error wording on both clients.
4. `docs/API_REFERENCE.md`, `AGENTS/API_DESIGN.md`, `AGENTS/SECURITY.md` §2.2.

## Follow-up

Decide on breach screening (option D) before the public launch; revisit the list when a real leak corpus is in scope.
