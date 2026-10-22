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
  // Before the prune: jobs presumed lost are failed first, and only finished jobs age out.
  { id: 'assets-sweep-nightly', jobType: JOB_TYPES.ASSETS_SWEEP_ORPHANS, pattern: '30 2 * * *' },
  { id: 'jobs-prune-nightly', jobType: JOB_TYPES.JOBS_PRUNE, pattern: '0 3 * * *' },
  { id: 'user-purge-nightly', jobType: JOB_TYPES.USER_PURGE, pattern: '30 3 * * *' },
];
