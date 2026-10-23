import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError, type Job } from 'bullmq';
import { DATA_EXPORT_TTL_DAYS, JOB_TYPES } from '@serendeva/types';
import { z } from 'zod';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { DataExportAssembler } from '../../data-export/data-export.assembler';
import { DATA_EXPORT_FAILURE, dataExportObjectKey } from '../../data-export/data-export.constants';
import { MS_PER_DAY } from '../platform.constants';
import type { PlatformJobHandler } from '../platform-job-handler.interface';

export interface UserExportResult {
  readonly exportId: string;
  readonly outcome: 'ready' | 'skipped';
  readonly sizeBytes?: number;
}

/** What `DataExportService.request` puts in the envelope. Only the export id is trusted: it names a row. */
const jobSchema = z.object({ data: z.object({ exportId: z.string().min(1) }) });

/**
 * `user:export`: builds one account's data file (DATA_LIFECYCLE.md §4). The `DataExport` row is the
 * record; this job only fulfils it, so it is safe to run twice:
 *  - a row that is no longer PENDING (done, failed, timed out) is left alone;
 *  - the file has one fixed key, so a retry replaces it and there is never a second file;
 *  - the row flips PENDING to READY in one conditional update, and if that matches nothing (the export
 *    was timed out meanwhile) the file just written is deleted again.
 * The account comes from the row, never from the job payload. A failed non-final attempt is simply
 * retried by BullMQ; the final one marks the row FAILED so the user can ask again.
 */
@Injectable()
export class UserExportHandler implements PlatformJobHandler {
  readonly jobType = JOB_TYPES.USER_EXPORT;
  private readonly logger = new Logger(UserExportHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assembler: DataExportAssembler,
    private readonly storage: StorageService,
  ) {}

  async handle(job: Job): Promise<UserExportResult> {
    const parsed = jobSchema.safeParse(job.data);
    if (!parsed.success) throw new UnrecoverableError('user:export job without an export id');
    const { exportId } = parsed.data.data;

    const row = await this.prisma.dataExport.findUnique({
      where: { id: exportId },
      select: { id: true, userId: true, status: true, user: { select: { isActive: true } } },
    });
    if (!row || row.status !== 'PENDING') return { exportId, outcome: 'skipped' };

    if (!row.user.isActive) {
      // Pending deletion: nothing should be newly written for this account.
      await this.fail(exportId, DATA_EXPORT_FAILURE.ACCOUNT_INACTIVE);
      return { exportId, outcome: 'skipped' };
    }

    const key = dataExportObjectKey(row.userId, exportId);
    try {
      const now = new Date();
      const { json, sizeBytes } = await this.assembler.assemble(row.userId, now);
      await this.storage.putJson(key, json);
      const { count } = await this.prisma.dataExport.updateMany({
        where: { id: exportId, status: 'PENDING' },
        data: {
          status: 'READY',
          objectKey: key,
          sizeBytes,
          readyAt: now,
          expiresAt: new Date(now.getTime() + DATA_EXPORT_TTL_DAYS * MS_PER_DAY),
        },
      });
      if (count === 0) {
        await this.deleteQuietly(key);
        return { exportId, outcome: 'skipped' };
      }
      return { exportId, outcome: 'ready', sizeBytes };
    } catch (err) {
      const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      this.logger.warn(
        `user:export ${exportId} failed (attempt ${job.attemptsMade + 1}): ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      if (isFinalAttempt) {
        await this.fail(exportId, DATA_EXPORT_FAILURE.EXPORT_FAILED);
        await this.deleteQuietly(key);
      }
      throw err;
    }
  }

  /** Best effort: if this too fails, the row is timed out by the next request or read of that user. */
  private async fail(exportId: string, errorCode: string): Promise<void> {
    try {
      await this.prisma.dataExport.updateMany({
        where: { id: exportId, status: 'PENDING' },
        data: { status: 'FAILED', errorCode },
      });
    } catch (err) {
      this.logger.error(`Could not mark export ${exportId} failed: ${String(err)}`);
    }
  }

  private async deleteQuietly(key: string): Promise<void> {
    try {
      await this.storage.deleteObject(key);
    } catch (err) {
      // The 7-day lifecycle rule on tmp/exports/ is the backstop. The key has the user id in it: log the failure, not the key.
      this.logger.warn(
        `Could not delete an export file: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
    }
  }
}
