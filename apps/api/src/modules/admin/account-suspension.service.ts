import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@serendeva/database';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  USER_DEACTIVATED_EVENT,
  type UserDeactivatedEvent,
} from '../../common/events/user-deactivated.event';
import type { PrivacyConfig } from '../../config/privacy.config';
import { isRecordNotFound } from '../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { isSwitchedOff } from '../auth/account-state';
import { ACCOUNT_DELETION_GRACE_DAYS, SUSPENSION_RETENTION_DAYS } from '@serendeva/types';
import {
  EMAIL_SERVICE,
  EmailDeliveryError,
  type EmailService,
} from '../auth/services/email.service';
import { TokenService } from '../auth/services/token.service';
import { DataExportAssembler } from '../data-export/data-export.assembler';
import { UserNotFoundException } from '../user/exceptions/user.exceptions';

/** Longest reason and operator name the record keeps (the `operator_events` columns). */
export const SUSPENSION_REASON_MAX = 500;
export const SUSPENSION_ACTOR_MAX = 100;

/** Who acted and why: every suspend and every lift that changes something is recorded with both (#315). */
export interface OperatorInput {
  readonly reason: string;
  readonly actor: string;
}

export interface ErasureOutcome {
  readonly userId: string;
  /** False when a deletion was already pending (its date is kept). */
  readonly changed: boolean;
  readonly erasureDate: Date;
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
 * transaction, records who did it and why (`OperatorEvent`), and makes sign-in answer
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
    private readonly exports: DataExportAssembler,
  ) {}

  /**
   * Records an erasure request made through the privacy contact by someone who cannot sign in (a
   * suspended account, SECURITY.md §2.5), exactly as their own `DELETE /users/me` would: the account goes
   * off, every session ends, and the nightly purge erases it 30 days after the request. A request already
   * pending keeps its date (the 30-day clock never restarts). Refused once the purge has claimed it.
   */
  async requestErasure(email: string, input: OperatorInput): Promise<ErasureOutcome> {
    const { reason, actor } = checkAction(input);
    return this.prisma.$transaction(async (tx) => {
      await lockAccount(tx, email);
      const user = await tx.user.findUnique({
        where: { email: normalise(email) },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletionRequestedAt: true,
          purgeStartedAt: true,
        },
      });
      if (!user) throw new UserNotFoundException();
      if (user.purgeStartedAt !== null) throw new AccountBeingErasedError();
      const requestedAt = user.deletionRequestedAt ?? new Date();
      // A pending deletion is the one inactive state a sign-in undoes. An account that was already off
      // for another reason (suspended, or switched off by hand) must stay off: a hand switch-off becomes
      // a suspension, so sign-in keeps answering ACCOUNT_SUSPENDED until the purge erases it.
      const keepOff = isSwitchedOff(user);
      await tx.user.update({
        where: { id: user.id },
        data: {
          isActive: false,
          deletionRequestedAt: requestedAt,
          ...(keepOff && user.suspendedAt === null ? { suspendedAt: new Date() } : {}),
        },
      });
      await this.tokens.revokeAllForUser(user.id, tx);
      await tx.pushToken.deleteMany({ where: { userId: user.id } });
      await tx.operatorEvent.create({
        data: { userId: user.id, action: 'ERASURE_REQUESTED', reason, actor },
      });
      return {
        userId: user.id,
        changed: user.deletionRequestedAt === null,
        erasureDate: addDays(requestedAt, ACCOUNT_DELETION_GRACE_DAYS),
      };
    });
  }

  /**
   * Builds the owner's data export (the same file `GET /users/me/data-export` gives) for an operator to
   * send to someone who cannot sign in, and records who exported it and why. The record is written
   * first: no file leaves without one.
   */
  async exportData(email: string, input: OperatorInput): Promise<string> {
    const { reason, actor } = checkAction(input);
    const user = await this.prisma.user.findUnique({
      where: { email: normalise(email) },
      select: { id: true },
    });
    if (!user) throw new UserNotFoundException();
    await this.prisma.operatorEvent.create({
      data: { userId: user.id, action: 'EXPORTED', reason, actor },
    });
    const { json } = await this.exports.assemble(user.id, new Date());
    return json;
  }

  async suspend(email: string, action: OperatorInput): Promise<SuspensionOutcome> {
    const { reason, actor } = checkAction(action);
    const done = await this.prisma.$transaction(async (tx) => {
      await lockAccount(tx, email);
      const user = await tx.user.findUnique({
        where: { email: normalise(email) },
        select: {
          id: true,
          email: true,
          suspendedAt: true,
          deletionRequestedAt: true,
          purgeStartedAt: true,
        },
      });
      if (!user) throw new UserNotFoundException();
      // Nothing to suspend, and nothing true to tell the owner, once the purge is erasing the account.
      if (user.purgeStartedAt !== null) throw new AccountBeingErasedError();
      const suspendedAt = user.suspendedAt ?? new Date();
      // Always written, keeping the first timestamp (the 12-month clock runs from it): a repeat also
      // repairs a row whose isActive was flipped back by hand while suspendedAt stayed set.
      await tx.user.update({
        where: { id: user.id },
        data: { suspendedAt, isActive: false },
      });
      // Always: a repeat also ends any session issued since the first call.
      await this.tokens.revokeAllForUser(user.id, tx);
      // Forget every phone here, not through the event below: run from the command line, no listener
      // hears it. As after a password reset, whoever holds those phones may not be the owner.
      await tx.pushToken.deleteMany({ where: { userId: user.id } });
      // A repeat is recorded too: it is an operator's decision, often with a new reason.
      await tx.operatorEvent.create({
        data: { userId: user.id, action: 'SUSPENDED', reason, actor },
      });
      return {
        userId: user.id,
        address: user.email,
        changed: user.suspendedAt === null,
        deletionPending: user.deletionRequestedAt !== null,
        erasureDate: erasureDate(suspendedAt, user.deletionRequestedAt),
      };
    });

    // After the commit: close the account's live Socket.io connections in this process. Run from the
    // command line this reaches no socket; those close when their access token expires.
    this.events.emit(USER_DEACTIVATED_EVENT, {
      userId: done.userId,
    } satisfies UserDeactivatedEvent);
    const notice = await this.notify(() =>
      this.email.sendAccountSuspendedEmail(done.address, {
        reason,
        contact: this.contact(),
        erasureDate: done.erasureDate,
        deletionPending: done.deletionPending,
      }),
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
  async lift(email: string, action: OperatorInput): Promise<SuspensionOutcome> {
    const { reason, actor } = checkAction(action);
    const done = await this.prisma.$transaction(async (tx) => {
      await lockAccount(tx, email);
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
      const wasSuspended = user.suspendedAt !== null;
      if (!isSwitchedOff(user)) {
        return {
          userId: user.id,
          address: user.email,
          changed: false,
          deletionPending,
          wasSuspended,
        };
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
      await tx.operatorEvent.create({
        data: { userId: user.id, action: 'LIFTED', reason, actor },
      });
      return { userId: user.id, address: user.email, changed: true, deletionPending, wasSuspended };
    });

    // Only an account that works again hears about it: one kept off by a pending deletion has
    // nothing to sign in to, and a lift that changed nothing has nothing to say.
    const notice =
      done.changed && !done.deletionPending
        ? await this.notify(() =>
            this.email.sendAccountRestoredEmail(done.address, { wasSuspended: done.wasSuspended }),
          )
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
      // An EmailDeliveryError's message is built to be safe to log (HTTP status, provider error name);
      // anything else gives its name only, as its message can echo the address.
      const why =
        err instanceof EmailDeliveryError
          ? err.message
          : err instanceof Error
            ? err.name
            : 'unknown';
      this.logger.warn(`Suspension notice not sent (${why})`);
      return 'failed';
    }
  }
}

/** Trims both values and refuses what the record cannot keep: empty, too long, or holding control characters. */
export function checkAction(action: OperatorInput): OperatorInput {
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

/**
 * Refused: control characters (newlines included), format characters (bidi overrides, zero-width
 * characters) and the Unicode line and paragraph separators. The reason goes into an email, the owner's
 * export and a log line, where any of them could hide or reorder text.
 */
const CONTROL_CHARACTER = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

function isRecordable(value: string, max: number): boolean {
  return value.length > 0 && value.length <= max && !CONTROL_CHARACTER.test(value);
}

/** Accounts are stored with a lower-cased email (RegisterDto). */
function normalise(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Locks the account's row for the rest of the transaction, so a suspend and a lift by two operators run
 * one after the other instead of acting on each other's stale read. No row, no lock: the lookup after it
 * then reports the missing account.
 */
async function lockAccount(tx: Prisma.TransactionClient, email: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "email" = ${normalise(email)} FOR UPDATE`;
}

/**
 * When the purge erases a suspended account: 365 days after the (first) suspension, or the end of the
 * owner's 30-day deletion grace if they had asked for deletion and that comes first.
 */
export function erasureDate(suspendedAt: Date, deletionRequestedAt: Date | null): Date {
  const bySuspension = addDays(suspendedAt, SUSPENSION_RETENTION_DAYS);
  if (!deletionRequestedAt) return bySuspension;
  const byDeletion = addDays(deletionRequestedAt, ACCOUNT_DELETION_GRACE_DAYS);
  return byDeletion < bySuspension ? byDeletion : bySuspension;
}

function addDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * 86_400_000);
}
