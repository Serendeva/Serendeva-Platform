import { JOB_TYPES, type JobType } from '@serendeva/types';

export interface PlatformSchedule {
  /** Stable id: BullMQ keeps one schedule per id, so restarts and extra instances never duplicate it. */
  readonly id: string;
  readonly jobType: JobType;
  /** Cron, evaluated in UTC. */
  readonly pattern: string;
}

/** Recurring `platform` jobs (DATA_LIFECYCLE.md §3, §5). Off-peak, and spread so they do not overlap. */
export const PLATFORM_SCHEDULES: readonly PlatformSchedule[] = [
  { id: 'jobs-prune-nightly', jobType: JOB_TYPES.JOBS_PRUNE, pattern: '0 3 * * *' },
  { id: 'user-purge-nightly', jobType: JOB_TYPES.USER_PURGE, pattern: '30 3 * * *' },
];
