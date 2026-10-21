import { Injectable } from '@nestjs/common';
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  type DeleteAccountInput,
  type DeleteAccountResponse,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { ReauthService } from '../auth/services/reauth.service';
import { TokenService } from '../auth/services/token.service';
import { UserNotFoundException } from './exceptions/user.exceptions';

const MS_PER_DAY = 86_400_000;

/**
 * `DELETE /users/me`, first half of DATA_LIFECYCLE.md §4: confirm identity, then deactivate the account
 * and end every session. Nothing is erased yet; the data waits out a 30-day grace period (signing in
 * again cancels the deletion) and the nightly `user:purge` job removes it afterwards.
 */
@Injectable()
export class AccountDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reauth: ReauthService,
    private readonly tokens: TokenService,
  ) {}

  async request(userId: string, credentials: DeleteAccountInput): Promise<DeleteAccountResponse> {
    await this.reauth.confirm(userId, credentials);

    const now = new Date();
    // Only an active account is switched, so a repeated request cannot restart the 30-day clock.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, isActive: true },
      data: { isActive: false, deletionRequestedAt: now },
    });
    // Run again on a repeat: refresh tokens are already refused for an inactive account, so a crash
    // between the two steps is harmless, and this closes any session created in the gap.
    await this.tokens.revokeAllForUser(userId);

    let requestedAt = now;
    if (count === 0) {
      const existing = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { deletionRequestedAt: true },
      });
      if (!existing) throw new UserNotFoundException();
      // Inactive without a request date should not happen; treat it as requested now.
      requestedAt = existing.deletionRequestedAt ?? now;
    }

    return {
      status: 'PENDING_DELETION',
      requestedAt: requestedAt.toISOString(),
      purgeAt: new Date(
        requestedAt.getTime() + ACCOUNT_DELETION_GRACE_DAYS * MS_PER_DAY,
      ).toISOString(),
    };
  }
}
