/** Internal event: a job reached a terminal state (COMPLETED or FAILED). Emitted once per transition. */
export const JOB_ENDED_EVENT = 'job.ended';

export interface JobEndedEvent {
  readonly jobId: string;
  /** The job's owner; ownerless jobs are never announced to anyone. */
  readonly userId: string;
}
