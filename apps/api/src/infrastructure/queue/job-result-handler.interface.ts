import type { Prisma } from '@serendeva/database';
import type { JobType } from '@serendeva/types';
import type { ResultAssets } from './result-assets.service';

/**
 * One handler per job type, self-registered with JobResultService at boot
 * (OnModuleInit) -- NOT a NestJS DI multi-provider token, since NestJS
 * overwrites same-token providers across modules rather than merging them
 * the way Angular's `multi: true` does.
 */
export interface JobResultHandler {
  readonly jobType: JobType;

  onCompleted(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    result: unknown,
  ): Promise<{ entityId: string }>;

  /**
   * The files a completed result names and the folder this job may write to. The job result service
   * checks the keys against the folder and copies them into the assets bucket before `onCompleted` runs
   * (docs/decisions/worker-bucket.md). Omit it for a job type whose result names no file. Throws on a
   * malformed result; `onCompleted` then rejects the same result itself.
   */
  resultAssets?(
    job: { id: string; userId: string | null; entityId: string | null },
    result: unknown,
  ): ResultAssets;

  onFailed(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }>;
}
