import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import type { AuthResponse, PublicUser, Role } from '@serendeva/types';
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
        await this.tokens.revokeAllForUser(existingUser.id);
        user = await this.prisma.user.update({
          where: { id: existingUser.id },
          data: { isVerified: true, passwordHash: null },
        });
      }

      await this.prisma.oAuthAccount.create({
        data: {
          provider: GOOGLE_PROVIDER,
          providerAccountId: payload.sub,
          userId: existingUser.id,
        },
      });
      return user;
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
