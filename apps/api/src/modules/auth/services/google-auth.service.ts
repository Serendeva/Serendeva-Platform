import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { Prisma } from '@serendeva/database';
import type { AuthResponse, PublicUser, Role } from '@serendeva/types';
import { isRecordNotFound } from '../../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { TokenService } from './token.service';
import {
  AccountSuspendedException,
  InvalidGoogleTokenException,
} from '../exceptions/auth.exceptions';
import { isSwitchedOff } from '../account-state';

function isUniqueConstraintViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

const GOOGLE_PROVIDER = 'google';

/** How recent a Google ID token must be to count as proof of presence for an irreversible action. */
export const GOOGLE_REAUTH_MAX_AGE_S = 300;

interface GooglePayload {
  readonly sub: string;
  /** Seconds since epoch when Google issued the token (undefined if the token carries none). */
  readonly issuedAt: number | undefined;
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
  readonly isActive: boolean;
  readonly deletionRequestedAt: Date | null;
  readonly purgeStartedAt: Date | null;
  readonly suspendedAt: Date | null;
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

  async signIn(idToken: string): Promise<AuthResponse> {
    const payload = await this.verify(idToken);

    const existingLink = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: payload.sub },
      },
      include: { user: true },
    });

    if (existingLink && isSwitchedOff(existingLink.user)) throw new AccountSuspendedException();
    let user = existingLink?.user ?? (await this.linkOrCreateUser(payload));
    if (!user.isActive) {
      // DATA_LIFECYCLE.md §4: signing in again during the 30-day grace period cancels the deletion.
      // The first-link path reactivates inside `linkExistingUser`; this covers every later sign-in.
      user = await this.reactivate(user);
    }

    const pair = await this.tokens.issueTokenPair({ id: user.id, role: user.role as Role });
    return { ...pair, user: this.toPublicUser(user) };
  }

  /**
   * True only when `idToken` is a valid, freshly issued Google token for the Google account linked to `userId`.
   * Read-only: used to re-confirm identity before an irreversible action, never to sign anyone in.
   */
  async confirmLinkedAccount(userId: string, idToken: string): Promise<boolean> {
    let payload: GooglePayload;
    try {
      payload = await this.verify(idToken);
    } catch (err) {
      if (err instanceof InvalidGoogleTokenException) return false;
      throw err;
    }
    // A Google ID token stays valid for about an hour and may have been logged or leaked: only a token
    // minted a moment ago shows the holder just signed in with Google. (A single-use nonce would be
    // stricter; deletion is idempotent and the 30-day grace period is reversible, so freshness suffices.)
    const age = Math.floor(Date.now() / 1000) - (payload.issuedAt ?? 0);
    if (payload.issuedAt === undefined || age > GOOGLE_REAUTH_MAX_AGE_S) return false;

    const link = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: payload.sub },
      },
      select: { userId: true },
    });
    return link?.userId === userId;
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
      issuedAt: payload.iat,
      email: payload.email.toLowerCase(),
      givenName: payload.given_name ?? '',
      familyName: payload.family_name ?? '',
    };
  }

  private async linkOrCreateUser(payload: GooglePayload): Promise<UserRow> {
    const existingUser = await this.prisma.user.findUnique({ where: { email: payload.email } });
    if (existingUser) return this.linkExistingUser(existingUser, payload);

    try {
      return await this.prisma.$transaction(async (tx) => {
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
    } catch (err) {
      if (!isUniqueConstraintViolation(err)) throw err;
      // TOCTOU: a concurrent request (another Google sign-in, or a plain /auth/register)
      // created a User row for this email between our findUnique above and this create.
      // Re-resolve through the same existing-user path rather than surfacing a raw 500 --
      // this is idempotent success for the caller, not an error, since the outcome (this
      // email now has a User row, and this Google identity should end up linked to it) is
      // exactly what would have happened without the race.
      const racedUser = await this.prisma.user.findUnique({ where: { email: payload.email } });
      if (!racedUser) throw err;
      return this.linkExistingUser(racedUser, payload);
    }
  }

  private async linkExistingUser(existingUser: UserRow, payload: GooglePayload): Promise<UserRow> {
    // Before anything is changed: an account being erased gets no password wipe or session revocation,
    // and a suspended one (or one switched off by hand) is not linked at all (#310).
    if (existingUser.purgeStartedAt) throw new InvalidGoogleTokenException();
    if (isSwitchedOff(existingUser)) throw new AccountSuspendedException();
    let user = existingUser;

    if (!existingUser.isVerified) {
      // Account pre-hijacking mitigation: an unverified existing account may have been
      // registered by an attacker using the victim's email before the victim ever signed
      // up (our /auth/register issues tokens immediately, without requiring email
      // verification first). Auto-linking on email match alone -- without this -- would
      // leave the attacker's password still valid on the now-Google-verified account,
      // giving both parties access. Null the stale password and kill any live sessions
      // the attacker may hold; Google is now the sole authentication path for this account
      // until/unless a real password is set through a flow that requires proving Google
      // ownership first. A verified existing account never hits this branch -- our own
      // verification flow already proved the real owner controls the inbox.
      //
      // This runs BEFORE the OAuthAccount link is created (not after): signIn() takes the
      // fast path via an existing OAuthAccount on every later call, so if a crash landed
      // between creating the link and securing the account, the account would stay
      // permanently linked-but-unsecured -- this order never re-enters this branch skipped.
      // Worst case on a crash here is a harmless retry (isVerified/passwordHash update
      // succeeds but the link doesn't) -- the next attempt just re-runs both steps, and by
      // then isVerified is already true so this branch is skipped and the link gets created.
      // (revokeAllForUser must run before the user.update: if a crash landed between THESE
      // two, isVerified would still be false, so a retry would re-enter this branch and
      // re-revoke -- a harmless no-op re-run rather than a silent gap.)
      await this.tokens.revokeAllForUser(existingUser.id);
      user = await this.prisma.user.update({
        where: { id: existingUser.id },
        data: { isVerified: true, passwordHash: null },
      });
    }

    if (!user.isActive) {
      // Per DATA_LIFECYCLE.md §4: logging in again during the 30-day deletion grace period
      // cancels the pending deletion and reactivates the account. Uses `user.id` (not
      // `existingUser.id`) since `user` may already be the post-mitigation-update row from
      // the block above -- reactivating based on the freshest known state, not the original
      // pre-mitigation snapshot. Independent of the verification-mitigation branch above: a
      // deletion-pending-and-unverified account (unusual but possible) gets both fixes
      // applied, each correct regardless of the other's outcome.
      user = await this.reactivate(user);
    }

    try {
      await this.prisma.oAuthAccount.create({
        data: {
          provider: GOOGLE_PROVIDER,
          providerAccountId: payload.sub,
          userId: existingUser.id,
        },
      });
    } catch (err) {
      // TOCTOU: a concurrent sign-in for the same Google account (or, less likely, the same
      // user linking twice) already created this exact link. The security work above (if
      // any) already ran and is idempotent regardless of which concurrent caller's write
      // "won" -- the link existing is success, not an error.
      if (!isUniqueConstraintViolation(err)) throw err;
    }
    return user;
  }

  /**
   * Cancels a pending deletion. Refused once the nightly purge has claimed the account, and the write
   * carries that condition itself, so a claim landing after the caller's read still wins.
   */
  private async reactivate(user: UserRow): Promise<UserRow> {
    if (user.purgeStartedAt) throw new InvalidGoogleTokenException();
    // Only a pending self-deletion is cancelled; the write's own condition also loses to a suspension
    // landing after the caller's read (#310).
    if (isSwitchedOff(user)) throw new AccountSuspendedException();
    try {
      return await this.prisma.user.update({
        where: { id: user.id, purgeStartedAt: null, suspendedAt: null },
        data: { isActive: true, deletionRequestedAt: null },
      });
    } catch (err) {
      if (isRecordNotFound(err)) throw new InvalidGoogleTokenException();
      throw err;
    }
  }

  private toPublicUser(user: UserRow): PublicUser {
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
