import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  type DeleteAccountInput,
  type DeleteAccountResponse,
} from '@serendeva/types';
import {
  USER_DEACTIVATED_EVENT,
  type UserDeactivatedEvent,
} from '../../common/events/user-deactivated.event';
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
    private readonly events: EventEmitter2,
  ) {}

  async request(userId: string, credentials: DeleteAccountInput): Promise<DeleteAccountResponse> {
    await this.reauth.confirm(userId, credentials);

    const now = new Date();
    // One transaction: deactivation and session revocation commit together. A sign-in racing this
    // request waits on the row lock and then (correctly) cancels the deletion with sessions of its own,
    // and a crash cannot leave an inactive account whose old refresh tokens would work again after a
    // later reactivation.
    const requestedAt = await this.prisma.$transaction(async (tx) => {
      // Only an active account is switched, so a repeat cannot restart the 30-day clock.
      const { count } = await tx.user.updateMany({
        where: { id: userId, isActive: true },
        data: { isActive: false, deletionRequestedAt: now },
      });
      await this.tokens.revokeAllForUser(userId, tx);
      if (count > 0) return now;

      const existing = await tx.user.findUnique({
        where: { id: userId },
        select: { deletionRequestedAt: true },
      });
      if (!existing) throw new UserNotFoundException();
      if (existing.deletionRequestedAt) return existing.deletionRequestedAt;
      // Inactive with no request date: write it, or the nightly purge (which finds accounts by this
      // date) would never pick the account up.
      await tx.user.updateMany({
        where: { id: userId, isActive: false, deletionRequestedAt: null },
        data: { deletionRequestedAt: now },
      });
      return now;
    });

    // After the commit: close live Socket.io connections of the account.
    this.events.emit(USER_DEACTIVATED_EVENT, { userId } satisfies UserDeactivatedEvent);

    return {
      status: 'PENDING_DELETION',
      requestedAt: requestedAt.toISOString(),
      purgeAt: new Date(
        requestedAt.getTime() + ACCOUNT_DELETION_GRACE_DAYS * MS_PER_DAY,
      ).toISOString(),
    };
  }
}
