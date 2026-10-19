import { z } from 'zod';
import { paginationQuerySchema } from './api';
import { JOB_TYPES, type JobType } from './contracts';
import type { JobStatus } from './enums';

/** `active` is shorthand for QUEUED + PROCESSING (the reconnect-reconciliation query). */
export const JOB_STATUS_FILTER = ['active', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'] as const;

const jobTypeValues = Object.values(JOB_TYPES) as [JobType, ...JobType[]];

export const jobListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(JOB_STATUS_FILTER).optional(),
    type: z.enum(jobTypeValues).optional(),
  })
  .strict();
export type JobListQuery = z.infer<typeof jobListQuerySchema>;

export interface JobError {
  readonly code: string;
  readonly message: string;
}

/** Client-safe, flat result projection: ids (or lists of ids), labels and signed URLs only -- never raw R2 keys. */
export type JobResultView = Readonly<
  Record<string, string | number | boolean | null | readonly string[]>
>;

export interface JobResponse {
  readonly id: string;
  readonly type: JobType;
  readonly status: JobStatus;
  /** Coarse: 100 once terminal, else 0 (worker progress is not persisted yet). */
  readonly progress: number;
  readonly entityId: string | null;
  readonly entityType: string | null;
  readonly result: JobResultView | null;
  readonly error: JobError | null;
  readonly queuedAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
}
