import { createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import { ACCOUNT_DELETION_GRACE_DAYS, JOB_TYPES } from '@serendeva/types';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { GoogleCalendarSyncService } from '../../calendar/google-calendar-sync.service';
import type { PlatformJobHandler } from '../platform-job-handler.interface';
import {
  MS_PER_DAY,
  PURGE_BATCH_SIZE,
  PURGE_CLAIM_STALE_MS,
  PURGE_REDIS_PATTERNS,
  userPurgePrefixes,
} from '../platform.constants';

export interface UserPurgeResult {
  readonly purged: number;
  readonly skipped: number;
  readonly failed: number;
}

/** Ids are cuids; anything else could turn a Redis pattern into a wildcard over other users' keys. */
const SAFE_ID = /^[A-Za-z0-9_-]+$/;
const REDIS_SCAN_COUNT = 200;

/**
 * `user:purge` (nightly): the second half of account deletion (DATA_LIFECYCLE.md §4). It finds every
 * account that asked to be deleted more than 30 days ago and erases it. The scan is the source of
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
    private readonly cache: CacheService,
    private readonly calendar: GoogleCalendarSyncService,
    private readonly config: ConfigService,
  ) {}

  async handle(_job: Job): Promise<UserPurgeResult> {
    const result = await this.purgeDue(new Date());
    this.logger.log(
      `user:purge purged ${result.purged}, skipped ${result.skipped}, failed ${result.failed}`,
    );
    if (result.failed > 0) {
      // A half-purged account is a compliance incident (DATA_LIFECYCLE.md §4): fail loudly so the job
      // is retried and the final failure reaches the alert line.
      throw new Error(
        `user:purge failed for ${result.failed} of ${result.purged + result.skipped + result.failed} accounts`,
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
        where: this.dueWhere(now),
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
    return { purged, skipped, failed: failedIds.size };
  }

  /** `false` when another run holds the account; `true` once nothing of it is left. */
  async purgeUser(userId: string, now: Date): Promise<boolean> {
    if (!SAFE_ID.test(userId)) throw new Error(`Refusing to purge an account with an odd id`);
    const secret = this.config.get<string>('platform.tombstoneSecret') ?? '';
    // Without the secret the tombstone would be an unkeyed hash of an email: refuse before erasing.
    if (secret === '') throw new Error('TOMBSTONE_HMAC_SECRET is not set; not purging accounts');

    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, ...this.dueWhere(now) },
      data: { purgeStartedAt: now },
    });
    if (count === 0) return false;

    await this.calendar.disconnect(userId);
    for (const prefix of userPurgePrefixes(userId)) await this.storage.deletePrefix(prefix);
    for (const pattern of PURGE_REDIS_PATTERNS) await this.deleteRedisKeys(pattern(userId));

    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
      if (!user) return; // already erased by an earlier run that crashed after committing
      const emailHash = createHmac('sha256', secret).update(user.email.toLowerCase()).digest('hex');
      await tx.deletedAccount.upsert({
        where: { emailHash },
        create: { emailHash, deletedAt: now },
        update: { deletedAt: now },
      });
      // Vendor-side aggregates stay truthful without identity: the events lose their user reference.
      await tx.catalogEvent.updateMany({ where: { userId }, data: { userId: null } });
      await tx.processingJob.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
    });
    return true;
  }

  private dueWhere(now: Date) {
    const graceEnd = new Date(now.getTime() - ACCOUNT_DELETION_GRACE_DAYS * MS_PER_DAY);
    return {
      isActive: false,
      deletionRequestedAt: { lte: graceEnd },
      OR: [
        { purgeStartedAt: null },
        { purgeStartedAt: { lt: new Date(now.getTime() - PURGE_CLAIM_STALE_MS) } },
      ],
    };
  }

  /** SCAN (never KEYS, which blocks Redis) and UNLINK every key matching `pattern`. */
  private async deleteRedisKeys(pattern: string): Promise<void> {
    let cursor = '0';
    do {
      const [next, keys] = await this.cache.client.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        REDIS_SCAN_COUNT,
      );
      cursor = next;
      if (keys.length > 0) await this.cache.client.unlink(...keys);
    } while (cursor !== '0');
  }
}
