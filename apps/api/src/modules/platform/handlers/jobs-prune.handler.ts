import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { JOB_TYPES } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { PlatformJobHandler } from '../platform-job-handler.interface';
import {
  DATA_EXPORT_RECORD_RETENTION_DAYS,
  JOBS_PRUNE_BATCH_SIZE,
  MS_PER_DAY,
  PROCESSING_JOB_RETENTION_DAYS,
  REFRESH_TOKEN_GRACE_DAYS,
} from '../platform.constants';

export interface JobsPruneResult {
  readonly processingJobs: number;
  readonly refreshTokens: number;
  readonly dataExports: number;
}

/**
 * `jobs:prune` (nightly): enforces the retention table in DATA_LIFECYCLE.md §3. A finished
 * `ProcessingJob` keeps its payload and result JSON, which can reference sensitive context, so it does
 * not outlive 30 days; export records go 30 days after they were requested; refresh-token rows go 7 days after they expired (a revoked row is kept until then, because it is the evidence that revokes a whole family when a rotated token is replayed). Jobs that
 * never finished are left alone: `assets:sweep-orphans` fails them first, and only then do they age out.
 * Re-running is harmless (it only deletes rows that match), so a retry after a crash is safe.
 */
@Injectable()
export class JobsPruneHandler implements PlatformJobHandler {
  readonly jobType = JOB_TYPES.JOBS_PRUNE;
  private readonly logger = new Logger(JobsPruneHandler.name);

  constructor(private readonly prisma: PrismaService) {}

  async handle(_job: Job): Promise<JobsPruneResult> {
    const result = await this.prune(new Date());
    this.logger.log(
      `jobs:prune removed ${result.processingJobs} processing jobs, ${result.refreshTokens} refresh tokens and ${result.dataExports} export records`,
    );
    return result;
  }

  async prune(now: Date): Promise<JobsPruneResult> {
    const jobCutoff = daysBefore(now, PROCESSING_JOB_RETENTION_DAYS);
    const tokenCutoff = daysBefore(now, REFRESH_TOKEN_GRACE_DAYS);

    const processingJobs = await deleteInBatches(
      () =>
        this.prisma.processingJob.findMany({
          where: { status: { in: ['COMPLETED', 'FAILED'] }, queuedAt: { lt: jobCutoff } },
          select: { id: true },
          take: JOBS_PRUNE_BATCH_SIZE,
        }),
      (ids) => this.prisma.processingJob.deleteMany({ where: { id: { in: ids } } }),
    );
    const refreshTokens = await deleteInBatches(
      () =>
        this.prisma.refreshToken.findMany({
          // By expiry only, revoked or not. A revoked row is what lets a replayed token revoke its whole
          // family, so it must outlive the moment the token itself stops being accepted.
          where: { expiresAt: { lt: tokenCutoff } },
          select: { id: true },
          take: JOBS_PRUNE_BATCH_SIZE,
        }),
      (ids) => this.prisma.refreshToken.deleteMany({ where: { id: { in: ids } } }),
    );
    // The export file is already gone (7-day lifecycle rule); this removes the record that pointed at it.
    const dataExports = await deleteInBatches(
      () =>
        this.prisma.dataExport.findMany({
          where: { requestedAt: { lt: daysBefore(now, DATA_EXPORT_RECORD_RETENTION_DAYS) } },
          select: { id: true },
          take: JOBS_PRUNE_BATCH_SIZE,
        }),
      (ids) => this.prisma.dataExport.deleteMany({ where: { id: { in: ids } } }),
    );
    return { processingJobs, refreshTokens, dataExports };
  }
}

const daysBefore = (now: Date, days: number): Date => new Date(now.getTime() - days * MS_PER_DAY);

/** Deletes matching rows one batch at a time until a batch comes back short; returns the total. */
async function deleteInBatches(
  select: () => Promise<{ id: string }[]>,
  remove: (ids: string[]) => Promise<{ count: number }>,
): Promise<number> {
  let total = 0;
  for (;;) {
    const rows = await select();
    if (rows.length === 0) return total;
    const { count } = await remove(rows.map((row) => row.id));
    total += count;
    if (rows.length < JOBS_PRUNE_BATCH_SIZE) return total;
  }
}
