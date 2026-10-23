import { Injectable } from '@nestjs/common';
import type { DeleteAccountInput } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { DUMMY_PASSWORD_HASH } from '../auth.constants';
import {
  InvalidCredentialsException,
  ReauthBackoffException,
  ReauthenticationFailedException,
} from '../exceptions/auth.exceptions';
import { GoogleAuthService } from './google-auth.service';
import { LoginAttemptService } from './login-attempt.service';
import { PasswordService } from './password.service';

/** What a caller sends to prove they are the account holder (a password, a Google ID token, or both). */
export type ReauthCredentials = Pick<DeleteAccountInput, 'password' | 'googleIdToken'>;

/**
 * Asks "is this really the account holder?" before a sensitive action (account deletion, password
 * change), so a stolen access token is not enough. Any one valid proof passes. Wrong password guesses
 * share the login backoff, and every failure looks the same (including a Google-only account sent a
 * password) so the answer reveals nothing.
 */
@Injectable()
export class ReauthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly attempts: LoginAttemptService,
    private readonly google: GoogleAuthService,
  ) {}

  async confirm(userId: string, credentials: ReauthCredentials): Promise<void> {
    try {
      await this.attempts.enforceBackoff(userId);
    } catch (err) {
      if (err instanceof InvalidCredentialsException) throw new ReauthBackoffException();
      throw err;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });

    let confirmed = false;
    if (credentials.password !== undefined) {
      // Hash against a dummy when there is nothing to compare, so "no password on this account"
      // takes as long as "wrong password".
      const hash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
      const matches = await this.passwords.verify(hash, credentials.password);
      confirmed = matches && user?.passwordHash != null;
    }
    if (!confirmed && user && credentials.googleIdToken !== undefined) {
      confirmed = await this.google.confirmLinkedAccount(userId, credentials.googleIdToken);
    }

    if (!confirmed) {
      if (user) await this.attempts.recordFailure(userId);
      throw new ReauthenticationFailedException();
    }
    await this.attempts.clear(userId);
  }
}
