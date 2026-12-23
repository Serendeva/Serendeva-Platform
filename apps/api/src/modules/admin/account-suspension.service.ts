import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  USER_DEACTIVATED_EVENT,
  type UserDeactivatedEvent,
} from '../../common/events/user-deactivated.event';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { isSwitchedOff } from '../auth/account-state';
import { TokenService } from '../auth/services/token.service';
import { UserNotFoundException } from '../user/exceptions/user.exceptions';

export interface SuspensionOutcome {
  readonly userId: string;
  /** False when the call changed nothing (already suspended, or not switched off for a lift). */
  readonly changed: boolean;
  /** True when the owner had asked for deletion: after a lift the account stays off until they sign in. */
  readonly deletionPending: boolean;
}

/**
 * Suspends and lifts accounts (#310, SECURITY.md §2.5). Only an operator calls it, through the
 * `account` command (`src/cli/account.ts`); no HTTP route reaches it.
 *
 * A suspension is its own state (`suspendedAt`), never mixed up with a pending self-deletion: it turns
 * the account off (`isActive = false`, which the access-token check, the refresh and the realtime
 * handshake already refuse), revokes every refresh token in the same transaction, and makes sign-in
 * answer `ACCOUNT_SUSPENDED` instead of reactivating. Lifting it switches the account back on unless
 * the owner had asked for deletion, which then stays pending.
 */
@Injectable()
export class AccountSuspensionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly events: EventEmitter2,
  ) {}

  async suspend(email: string): Promise<SuspensionOutcome> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { email: normalise(email) },
        select: { id: true, suspendedAt: true, deletionRequestedAt: true },
      });
      if (!user) throw new UserNotFoundException();
      // Always written, keeping the first timestamp: a repeat also repairs a row whose isActive was
      // flipped back by hand while suspendedAt stayed set.
      await tx.user.update({
        where: { id: user.id },
        data: { suspendedAt: user.suspendedAt ?? new Date(), isActive: false },
      });
      // Always: a repeat also ends any session issued since the first call.
      await this.tokens.revokeAllForUser(user.id, tx);
      // Forget every phone here, not through the event below: run from the command line, no listener
      // hears it. As after a password reset, whoever holds those phones may not be the owner.
      await tx.pushToken.deleteMany({ where: { userId: user.id } });
      return {
        userId: user.id,
        changed: user.suspendedAt === null,
        deletionPending: user.deletionRequestedAt !== null,
      };
    });

    // After the commit: close the account's live Socket.io connections in this process. Run from the
    // command line this reaches no socket; those close when their access token expires.
    this.events.emit(USER_DEACTIVATED_EVENT, {
      userId: outcome.userId,
    } satisfies UserDeactivatedEvent);
    return outcome;
  }

  /**
   * Switches the account back on: a suspended one, or one switched off by hand (inactive with no
   * pending deletion), which no sign-in can turn on. A pending deletion stays pending.
   */
  async lift(email: string): Promise<SuspensionOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { email: normalise(email) },
        select: { id: true, isActive: true, suspendedAt: true, deletionRequestedAt: true },
      });
      if (!user) throw new UserNotFoundException();
      const deletionPending = user.deletionRequestedAt !== null;
      if (!isSwitchedOff(user)) return { userId: user.id, changed: false, deletionPending };
      await tx.user.update({
        where: { id: user.id },
        // A deletion the owner asked for stays pending (and the nightly purge still runs).
        data: { suspendedAt: null, isActive: user.deletionRequestedAt === null },
      });
      // No session outlives a suspension: one issued while it was committing is revoked here, so the
      // owner signs in afresh.
      await this.tokens.revokeAllForUser(user.id, tx);
      return { userId: user.id, changed: true, deletionPending };
    });
  }
}

/** Accounts are stored with a lower-cased email (RegisterDto). */
function normalise(email: string): string {
  return email.trim().toLowerCase();
}
