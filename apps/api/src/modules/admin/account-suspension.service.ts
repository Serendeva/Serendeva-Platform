import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  USER_DEACTIVATED_EVENT,
  type UserDeactivatedEvent,
} from '../../common/events/user-deactivated.event';
import type { PrivacyConfig } from '../../config/privacy.config';
import { isRecordNotFound } from '../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { isSwitchedOff } from '../auth/account-state';
import { EMAIL_SERVICE, type EmailService } from '../auth/services/email.service';
import { TokenService } from '../auth/services/token.service';
import { UserNotFoundException } from '../user/exceptions/user.exceptions';

/** Longest reason and operator name the record keeps (the `suspension_events` columns). */
export const SUSPENSION_REASON_MAX = 500;
export const SUSPENSION_ACTOR_MAX = 100;

/** Who acted and why: every suspend and every lift that changes something is recorded with both (#315). */
export interface OperatorAction {
  readonly reason: string;
  readonly actor: string;
}

/** The notice email: sent, failed (the change itself stands), or not due (nothing to tell the owner). */
export type SuspensionNotice = 'sent' | 'failed' | 'none';

export interface SuspensionOutcome {
  readonly userId: string;
  /** False when the call changed nothing (already suspended, or not switched off for a lift). */
  readonly changed: boolean;
  /** True when the owner had asked for deletion: after a lift the account stays off until they sign in. */
  readonly deletionPending: boolean;
  readonly notice: SuspensionNotice;
}

/** A lift once the nightly purge has claimed the account: the erasure cannot be stopped any more. */
export class AccountBeingErasedError extends Error {
  constructor() {
    super('The account is being erased by the purge; it cannot be switched back on.');
    this.name = 'AccountBeingErasedError';
  }
}

/** A reason or operator name the record cannot keep; the command checks first, this is the backstop. */
export class InvalidOperatorActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidOperatorActionError';
  }
}

/**
 * Suspends and lifts accounts (#310, #315, SECURITY.md §2.5). Only an operator calls it, through the
 * `account` command (`src/cli/account.ts`); no HTTP route reaches it.
 *
 * A suspension is its own state (`suspendedAt`), never mixed up with a pending self-deletion: it turns
 * the account off (`isActive = false`, which the access-token check, the refresh and the realtime
 * handshake already refuse), revokes every refresh token and forgets every phone in the same
 * transaction, records who did it and why (`SuspensionEvent`), and makes sign-in answer
 * `ACCOUNT_SUSPENDED` instead of reactivating. The owner is told by email, with the reason. Lifting it
 * switches the account back on unless the owner had asked for deletion, which then stays pending. An
 * account left suspended for 12 months is erased by the nightly purge (`SUSPENSION_RETENTION_DAYS`).
 */
@Injectable()
export class AccountSuspensionService {
  private readonly logger = new Logger(AccountSuspensionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly events: EventEmitter2,
    private readonly config: ConfigService,
    @Inject(EMAIL_SERVICE) private readonly email: EmailService,
  ) {}

  async suspend(email: string, action: OperatorAction): Promise<SuspensionOutcome> {
    const { reason, actor } = checkAction(action);
    const done = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { email: normalise(email) },
        select: { id: true, email: true, suspendedAt: true, deletionRequestedAt: true },
      });
      if (!user) throw new UserNotFoundException();
      // Always written, keeping the first timestamp (the 12-month clock runs from it): a repeat also
      // repairs a row whose isActive was flipped back by hand while suspendedAt stayed set.
      await tx.user.update({
        where: { id: user.id },
        data: { suspendedAt: user.suspendedAt ?? new Date(), isActive: false },
      });
      // Always: a repeat also ends any session issued since the first call.
      await this.tokens.revokeAllForUser(user.id, tx);
      // Forget every phone here, not through the event below: run from the command line, no listener
      // hears it. As after a password reset, whoever holds those phones may not be the owner.
      await tx.pushToken.deleteMany({ where: { userId: user.id } });
      // A repeat is recorded too: it is an operator's decision, often with a new reason.
      await tx.suspensionEvent.create({
        data: { userId: user.id, action: 'SUSPENDED', reason, actor },
      });
      return {
        userId: user.id,
        address: user.email,
        changed: user.suspendedAt === null,
        deletionPending: user.deletionRequestedAt !== null,
      };
    });

    // After the commit: close the account's live Socket.io connections in this process. Run from the
    // command line this reaches no socket; those close when their access token expires.
    this.events.emit(USER_DEACTIVATED_EVENT, {
      userId: done.userId,
    } satisfies UserDeactivatedEvent);
    const notice = await this.notify(() =>
      this.email.sendAccountSuspendedEmail(done.address, { reason, contact: this.contact() }),
    );
    return {
      userId: done.userId,
      changed: done.changed,
      deletionPending: done.deletionPending,
      notice,
    };
  }

  /**
   * Switches the account back on: a suspended one, or one switched off by hand (inactive with no
   * pending deletion), which no sign-in can turn on. A pending deletion stays pending. Refused once
   * the purge has claimed the account.
   */
  async lift(email: string, action: OperatorAction): Promise<SuspensionOutcome> {
    const { reason, actor } = checkAction(action);
    const done = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { email: normalise(email) },
        select: {
          id: true,
          email: true,
          isActive: true,
          suspendedAt: true,
          deletionRequestedAt: true,
          purgeStartedAt: true,
        },
      });
      if (!user) throw new UserNotFoundException();
      const deletionPending = user.deletionRequestedAt !== null;
      if (!isSwitchedOff(user)) {
        return { userId: user.id, address: user.email, changed: false, deletionPending };
      }
      if (user.purgeStartedAt !== null) throw new AccountBeingErasedError();
      try {
        await tx.user.update({
          // The claim is part of the write: a purge claiming the account between the read and this
          // update makes it match nothing, so an erasure is never half undone.
          where: { id: user.id, purgeStartedAt: null },
          // A deletion the owner asked for stays pending (and the nightly purge still runs).
          data: { suspendedAt: null, isActive: !deletionPending },
        });
      } catch (err) {
        if (isRecordNotFound(err)) throw new AccountBeingErasedError();
        throw err;
      }
      // No session outlives a suspension: one issued while it was committing is revoked here, so the
      // owner signs in afresh.
      await this.tokens.revokeAllForUser(user.id, tx);
      await tx.suspensionEvent.create({
        data: { userId: user.id, action: 'LIFTED', reason, actor },
      });
      return { userId: user.id, address: user.email, changed: true, deletionPending };
    });

    // Only an account that works again hears about it: one kept off by a pending deletion has
    // nothing to sign in to, and a lift that changed nothing has nothing to say.
    const notice =
      done.changed && !done.deletionPending
        ? await this.notify(() => this.email.sendAccountRestoredEmail(done.address))
        : 'none';
    return {
      userId: done.userId,
      changed: done.changed,
      deletionPending: done.deletionPending,
      notice,
    };
  }

  private contact(): string | null {
    return this.config.get<PrivacyConfig>('privacy')?.contactEmail ?? null;
  }

  /** The change is committed whatever the email does: a failed notice is reported, never rolled back. */
  private async notify(send: () => Promise<void>): Promise<SuspensionNotice> {
    try {
      await send();
      return 'sent';
    } catch (err) {
      // The error's name only: a provider message can echo the address.
      this.logger.warn(
        `Suspension notice not sent (${err instanceof Error ? err.name : 'unknown'})`,
      );
      return 'failed';
    }
  }
}

/** Trims both values and refuses what the record cannot keep: empty, too long, or holding control characters. */
export function checkAction(action: OperatorAction): OperatorAction {
  const reason = action.reason.trim();
  const actor = action.actor.trim();
  if (!isRecordable(reason, SUSPENSION_REASON_MAX)) {
    throw new InvalidOperatorActionError(
      `The reason must be 1 to ${SUSPENSION_REASON_MAX} characters on one line.`,
    );
  }
  if (!isRecordable(actor, SUSPENSION_ACTOR_MAX)) {
    throw new InvalidOperatorActionError(
      `The operator name must be 1 to ${SUSPENSION_ACTOR_MAX} characters on one line.`,
    );
  }
  return { reason, actor };
}

/** Control characters (newlines included) are refused: the reason goes into an email and a log line. */
const CONTROL_CHARACTER = /\p{Cc}/u;

function isRecordable(value: string, max: number): boolean {
  return value.length > 0 && value.length <= max && !CONTROL_CHARACTER.test(value);
}

/** Accounts are stored with a lower-cased email (RegisterDto). */
function normalise(email: string): string {
  return email.trim().toLowerCase();
}
