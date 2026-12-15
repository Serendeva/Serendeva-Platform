import { JOB_TYPES, type JobType } from '@serendeva/types';
import { JOBS_RECONCILE_EVERY_MINUTES } from './platform.constants';

export interface PlatformSchedule {
  /** Stable id: BullMQ keeps one schedule per id, so restarts and extra instances never duplicate it. */
  readonly id: string;
  readonly jobType: JobType;
  /** Cron, evaluated in UTC. */
  readonly pattern: string;
  /** Data every job of this schedule carries; a handler reads it to scope what it does. */
  readonly data?: Readonly<Record<string, unknown>>;
}

/** Recurring `platform` jobs (DATA_LIFECYCLE.md §3, §5). Off-peak, and spread so they do not overlap. */
export const PLATFORM_SCHEDULES: readonly PlatformSchedule[] = [
  // Before the prune: jobs presumed lost are failed first, and only finished jobs age out.
  { id: 'assets-sweep-nightly', jobType: JOB_TYPES.ASSETS_SWEEP_ORPHANS, pattern: '30 2 * * *' },
  // The same job type, scoped to the stale-job part only (no R2 walk), every few minutes: a result the API
  // missed is applied soon after the job's row turns stale, while BullMQ still holds the finished job.
  {
    id: 'jobs-reconcile',
    jobType: JOB_TYPES.ASSETS_SWEEP_ORPHANS,
    pattern: `*/${JOBS_RECONCILE_EVERY_MINUTES} * * * *`,
    data: { only: 'stale-jobs' },
  },
  { id: 'jobs-prune-nightly', jobType: JOB_TYPES.JOBS_PRUNE, pattern: '0 3 * * *' },
  { id: 'user-purge-nightly', jobType: JOB_TYPES.USER_PURGE, pattern: '30 3 * * *' },
];
