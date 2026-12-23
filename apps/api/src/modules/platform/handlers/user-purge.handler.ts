import { createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  JOB_TYPES,
  SUSPENSION_RETENTION_DAYS,
} from '@serendeva/types';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { WorkerStorageService } from '../../../infrastructure/storage/worker-storage.service';
import { GoogleCalendarSyncService } from '../../calendar/google-calendar-sync.service';
import type { PlatformJobHandler } from '../platform-job-handler.interface';
import {
  MS_PER_DAY,
  PURGE_BATCH_SIZE,
  PURGE_CLAIM_STALE_MS,
  PURGE_MIN_SECRET_LENGTH,
  PURGE_REDIS_KEYS,
  userPurgePrefixes,
  workerPurgePrefixes,
} from '../platform.constants';

export interface UserPurgeResult {
  readonly purged: number;
  readonly skipped: number;
  readonly failed: number;
  /** Accounts claimed but still not erased when the run ended (a failure after the claim, or a run in flight). */
  readonly pending: number;
}

/** Ids are cuids; anything else could change which Redis keys or R2 folders a path names. */
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/**
 * `user:purge` (nightly): the second half of account deletion (DATA_LIFECYCLE.md §4). It finds every
 * account that asked to be deleted more than 30 days ago, and every account suspended for more than
 * 12 months (#315, SECURITY.md §2.5), and erases it. The scan is the source of
 * truth, never a queued per-user job, so a lost job costs one night, not an erasure.
 *
 * Per account, in order: claim it (from then on signing in cannot bring it back), revoke the Google
 * grant, delete the R2 folders, delete its Redis keys, then one database transaction that anonymizes
 * `CatalogEvent` rows, drops its job rows, writes the tombstone and deletes the user (the cascade takes
 * every domain table). The user row goes last and the earlier steps are no-ops when repeated, so a crash
 * anywhere is finished by the next run (a claim left behind is reclaimable after an hour). R2 comes
 * before the rows on purpose: a surviving row is visible and fixable, an orphaned object is not.
 */
@Injectable()
export class UserPurgeHandler implements PlatformJobHandler {
  readonly jobType = JOB_TYPES.USER_PURGE;
  private readonly logger = new Logger(UserPurgeHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly workerStorage: WorkerStorageService,
    private readonly cache: CacheService,
    private readonly calendar: GoogleCalendarSyncService,
    private readonly config: ConfigService,
  ) {}

  async handle(_job: Job): Promise<UserPurgeResult> {
    const result = await this.purgeDue(new Date());
    this.logger.log(
      `user:purge purged ${result.purged}, skipped ${result.skipped}, failed ${result.failed}`,
    );
    // A half-purged account is a compliance incident (DATA_LIFECYCLE.md §4): fail loudly so the final
    // failure reaches the alert line. `pending` matters because a failure after the claim leaves the
    // claim fresh, so BullMQ's retry seconds later skips the account and would otherwise end "green".
    if (result.failed > 0 || result.pending > 0) {
      throw new Error(
        `user:purge failed for ${result.failed} accounts and left ${result.pending} accounts claimed but not erased`,
      );
    }
    return result;
  }

  async purgeDue(now: Date): Promise<UserPurgeResult> {
    let purged = 0;
    let skipped = 0;
    const failedIds = new Set<string>();
    for (;;) {
      const due = await this.prisma.user.findMany({
        // Failed accounts are left out of the query itself: otherwise 50 broken ones would fill the
        // batch every time and starve everyone behind them.
        where: {
          ...this.dueWhere(now),
          ...(failedIds.size > 0 ? { id: { notIn: [...failedIds] } } : {}),
        },
        select: { id: true },
        orderBy: { deletionRequestedAt: 'asc' },
        take: PURGE_BATCH_SIZE,
      });
      const todo = due.filter((row) => !failedIds.has(row.id));
      if (todo.length === 0) break;
      for (const { id } of todo) {
        try {
          if (await this.purgeUser(id, now)) purged += 1;
          else skipped += 1;
        } catch (err) {
          failedIds.add(id);
          this.logger.error(`user:purge failed for account ${id}: ${String(err)}`);
        }
      }
    }
    const pending = await this.prisma.user.count({
      where: { isActive: false, OR: this.dueReasons(now), purgeStartedAt: { not: null } },
    });
    return { purged, skipped, failed: failedIds.size, pending };
  }

  /** `false` when another run holds the account; `true` once nothing of it is left. */
  async purgeUser(userId: string, now: Date): Promise<boolean> {
    if (!SAFE_ID.test(userId)) throw new Error(`Refusing to purge an account with an odd id`);
    const secret = this.config.get<string>('platform.tombstoneSecret') ?? '';
    // Without a real secret the tombstone would be a guessable hash of an email: refuse before erasing.
    if (secret.length < PURGE_MIN_SECRET_LENGTH) {
      throw new Error(
        `TOMBSTONE_HMAC_SECRET is missing or shorter than ${PURGE_MIN_SECRET_LENGTH} characters; not purging accounts`,
      );
    }

    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, ...this.dueWhere(now) },
      // Stamped when the claim is made, not with the run's start: in a long run a late claim would
      // otherwise look stale at once and another run could take the account over.
      data: { purgeStartedAt: new Date() },
    });
    if (count === 0) return false;

    await this.calendar.disconnectForErasure(userId);
    for (const prefix of userPurgePrefixes(userId)) await this.storage.deletePrefix(prefix);
    for (const prefix of workerPurgePrefixes(userId)) await this.workerStorage.deletePrefix(prefix);
    await this.cache.client.unlink(...PURGE_REDIS_KEYS.map((key) => key(userId)));

    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
      if (!user) return; // already erased by an earlier run that crashed after committing
      const emailHash = createHmac('sha256', secret).update(user.email.toLowerCase()).digest('hex');
      await tx.deletedAccount.upsert({
        where: { emailHash },
        create: { emailHash, deletedAt: new Date() },
        // Erased twice (re-registered, deleted again): keep the date of the first erasure.
        update: {},
      });
      // Vendor-side aggregates stay truthful without identity: the events lose their user reference.
      await tx.catalogEvent.updateMany({ where: { userId }, data: { userId: null } });
      await tx.processingJob.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
    });
    return true;
  }

  /**
   * Why an inactive account is due: its owner asked for deletion more than 30 days ago, or an operator
   * suspended it more than 12 months ago and never lifted it (storage limitation, #315). A lift clears
   * `suspendedAt` and turns the account back on, so a lifted account never matches.
   */
  private dueReasons(now: Date) {
    return [
      { deletionRequestedAt: { lte: daysBefore(now, ACCOUNT_DELETION_GRACE_DAYS) } },
      { suspendedAt: { lte: daysBefore(now, SUSPENSION_RETENTION_DAYS) } },
    ];
  }

  private dueWhere(now: Date) {
    return {
      isActive: false,
      AND: [
        { OR: this.dueReasons(now) },
        {
          OR: [
            { purgeStartedAt: null },
            { purgeStartedAt: { lt: new Date(now.getTime() - PURGE_CLAIM_STALE_MS) } },
          ],
        },
      ],
    };
  }
}

function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * MS_PER_DAY);
}
