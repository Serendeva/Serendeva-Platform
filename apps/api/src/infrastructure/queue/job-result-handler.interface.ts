import type { Prisma } from '@serendeva/database';
import type { JobType } from '@serendeva/types';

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

  onFailed(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }>;
}
