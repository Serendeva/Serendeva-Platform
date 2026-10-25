import { JOB_STATUS, type JobResponse } from '@serendeva/types';

export interface SplitJobs {
  /** Queued or at work, newest first. */
  readonly inProgress: readonly JobResponse[];
  /** Finished, in the order the API sent them (newest first). */
  readonly earlier: readonly JobResponse[];
}

/** Whether a job is still queued or being worked on. */
export function isWorking(job: Pick<JobResponse, 'status'>): boolean {
  return (
    job.status === JOB_STATUS.QUEUED || job.status === JOB_STATUS.PROCESSING
  );
}

/**
 * Sorts what the two reads returned into the two sections of the screen. A job in both lists is
 * shown once. A history row that was still queued or at work when it was read counts as in
 * progress too, so that a job read by one list and not yet by the other is never lost (the next
 * read of both settles it).
 */
export function splitJobs(
  active: readonly JobResponse[],
  history: readonly JobResponse[],
): SplitJobs {
  const activeIds = new Set(active.map(job => job.id));
  // Offset paging shifts when a job is created meanwhile, so the next page can repeat a row.
  const once = (jobs: readonly JobResponse[]): JobResponse[] => [
    ...new Map(jobs.map(job => [job.id, job])).values(),
  ];
  const stillWorking = history.filter(
    job => isWorking(job) && !activeIds.has(job.id),
  );
  const inProgress = once([...active, ...stillWorking]).sort(
    (a, b) => Date.parse(b.queuedAt) - Date.parse(a.queuedAt),
  );
  const earlier = once(
    history.filter(job => !isWorking(job) && !activeIds.has(job.id)),
  );
  return { inProgress, earlier };
}
