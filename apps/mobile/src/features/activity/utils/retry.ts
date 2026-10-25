import { JOB_TYPES, JOB_STATUS, type JobResponse } from '@serendeva/types';
import type { NotificationRoute } from '../../../core/capabilities/notifications/handlers';

export interface ActivityRetry {
  readonly destination: NotificationRoute;
  /** Today's suggestions are read again first: the next read starts a new run after a failed one. */
  readonly refreshesSuggestions: boolean;
}

/** A failure older than this is history, not something to act on. */
export const RETRY_WINDOW_MS = 24 * 60 * 60_000;

const OUTFITS: NotificationRoute = {
  name: 'Main',
  params: { screen: 'Outfits' },
};

/** Where each kind of job is started over (a try-on is separate: it names an outfit). */
const RESTART: Readonly<Record<string, NotificationRoute>> = {
  [JOB_TYPES.GARMENT_PROCESS]: { name: 'AddClothing', params: undefined },
  [JOB_TYPES.AVATAR_GENERATE]: { name: 'BodyScanIntro', params: undefined },
  [JOB_TYPES.OUTFIT_RECOMMEND]: OUTFITS,
};

/** The Avatar tab, on an outfit when the job named one. */
function tryOn(outfitId: string | null): NotificationRoute {
  return {
    name: 'Main',
    params: {
      screen: 'TryOn',
      params: outfitId ? { outfitId } : undefined,
    },
  };
}

/** What opening a row shows: the thing the job made (or tried to make), when there is one. */
export function destinationFor(
  job: Pick<JobResponse, 'type' | 'entityId'>,
): NotificationRoute | null {
  switch (job.type) {
    case JOB_TYPES.GARMENT_PROCESS:
      // A garment that has since been deleted lands on the garment screen's own "gone" message.
      return job.entityId === null
        ? null
        : { name: 'GarmentDetail', params: { garmentId: job.entityId } };
    case JOB_TYPES.AVATAR_GENERATE:
      return { name: 'BodyScanResult', params: undefined };
    case JOB_TYPES.AVATAR_RENDER_TRY_ON:
      return tryOn(job.entityId);
    case JOB_TYPES.OUTFIT_RECOMMEND:
      return OUTFITS;
    default:
      return null;
  }
}

/**
 * There is no retry endpoint and a finished job never changes, so "Try again" starts the job's
 * flow over (the photos are not kept). Offered only for a failure of the last day that no later job
 * of the same kind made good; `allJobs` is everything loaded.
 */
export function retryFor(
  job: JobResponse,
  allJobs: readonly JobResponse[],
  now: number,
): ActivityRetry | null {
  if (job.status !== JOB_STATUS.FAILED) return null;

  const finished = Date.parse(job.completedAt ?? job.queuedAt);
  if (Number.isNaN(finished) || now - finished > RETRY_WINDOW_MS) return null;

  const queued = Date.parse(job.queuedAt);
  const isSuperseded = allJobs.some(
    other =>
      other.type === job.type &&
      other.status !== JOB_STATUS.FAILED &&
      Date.parse(other.queuedAt) > queued,
  );
  if (isSuperseded) return null;

  // The Avatar tab owns a try-on request (its "Try on" button asks again); the others start over.
  const destination =
    job.type === JOB_TYPES.AVATAR_RENDER_TRY_ON
      ? tryOn(job.entityId)
      : RESTART[job.type];
  return destination
    ? {
        destination,
        refreshesSuggestions: job.type === JOB_TYPES.OUTFIT_RECOMMEND,
      }
    : null;
}
