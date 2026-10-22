import type { Job } from 'bullmq';
import type { JobType } from '@serendeva/types';

/** Injection token for the list of handlers the platform worker dispatches to. */
export const PLATFORM_JOB_HANDLERS = Symbol('PLATFORM_JOB_HANDLERS');

/**
 * One `platform` queue job type. The worker picks the handler whose `jobType` equals the BullMQ job
 * name. Handlers must be safe to run again after a crash or a retry (BullMQ delivers at least once),
 * and must return only counts or ids, never user content: BullMQ keeps the return value in Redis.
 */
export interface PlatformJobHandler {
  readonly jobType: JobType;
  handle(job: Job): Promise<unknown>;
}
