import { JOB_TYPES, type JobResponse } from '@serendeva/types';

/**
 * The words of the Activity screen. Local to the app, in the voice of DESIGN_SYSTEM.md §8: calm,
 * specific, no codes, and never the server's own `error.message`. (The banner and push words stay
 * in `JOB_NOTIFICATION_COPY`, which also drives what the API pushes, so that table is left alone.)
 */

/** After this long in line or at work a job is "taking longer than usual". */
export const TAKING_LONG_MS = 5 * 60_000;

const TAKING_LONG = 'Taking longer than usual. You can keep using the app.';

interface JobWords {
  readonly label: string;
  readonly queued: string;
  readonly processing: string;
  readonly completed: string;
  /** What a failed job says when nothing more specific is known. */
  readonly failed: string;
}

/** What a job type the app does not know about says. */
const FALLBACK_WORDS: JobWords = {
  label: 'Background task',
  queued: 'In line.',
  processing: 'Working on it…',
  completed: 'Done.',
  failed: 'Something went wrong.',
};

const WORDS: Readonly<Record<string, JobWords>> = {
  [JOB_TYPES.GARMENT_PROCESS]: {
    label: 'Garment photo',
    queued: 'In line — usually under a minute.',
    processing: 'Removing the background and reading the details…',
    completed: 'Ready to see.',
    failed: 'We couldn’t process this photo. Try a clearer, well-lit one.',
  },
  [JOB_TYPES.AVATAR_GENERATE]: {
    label: 'Your avatar',
    queued: 'In line — this can take a few minutes.',
    processing: 'Building your 3D avatar…',
    completed: 'Your avatar is ready.',
    failed:
      'We couldn’t make your avatar. Try again with your whole body in frame, in good light.',
  },
  [JOB_TYPES.AVATAR_RENDER_TRY_ON]: {
    label: 'Outfit on your avatar',
    queued: 'In line — usually under a minute.',
    processing: 'Putting the outfit on your avatar…',
    completed: 'The outfit is on.',
    failed: 'We couldn’t try that outfit on.',
  },
  [JOB_TYPES.OUTFIT_RECOMMEND]: {
    label: 'Today’s outfits',
    queued: 'In line.',
    processing: 'Choosing from your wardrobe…',
    completed: 'Today’s outfits are ready.',
    failed: 'We couldn’t choose today’s outfits.',
  },
};

function wordsFor(type: string): JobWords {
  return WORDS[type] ?? FALLBACK_WORDS;
}

/** Why it failed, by `error.code`. A code that says no more than "it failed" is left out: the job's own sentence is used. */
const FAILURE_SENTENCES: Readonly<Record<string, string>> = {
  BG_REMOVAL_FAILED:
    'We couldn’t separate the item from its background. Try a photo on a plain surface.',
  CLASSIFICATION_LOW_CONFIDENCE:
    'We couldn’t tell what this item is. Try a clearer photo, taken straight on.',
  LANDMARKS_NOT_FOUND:
    'We couldn’t find your whole body in the photos. Stand back so you fit in frame, in good light.',
  REFERENCE_OBJECT_NOT_FOUND:
    'We couldn’t see the object we use for scale. Hold it in frame and try again.',
  MESH_GENERATION_FAILED:
    'We couldn’t build the 3D shape. Try again with new photos.',
  INPUT_ASSET_MISSING:
    'A photo didn’t arrive on our side. Please add it again.',
  CONTRACT_VERSION_MISMATCH:
    'Something went wrong on our side. Please try again later.',
  TIMED_OUT: 'This took longer than expected, so we stopped it.',
  ENQUEUE_FAILED: 'We couldn’t get this started. Please try again.',
  ATTEMPT_ABORTED: 'This was stopped before it finished.',
};

/** The title of a job's row. */
export function jobLabel(type: string): string {
  return wordsFor(type).label;
}

/** Whether a job queued at `queuedAt` has waited long enough to say so. A time ahead of `now` counts as zero. */
export function isTakingLong(queuedAt: string, now: number): boolean {
  const queued = Date.parse(queuedAt);
  if (Number.isNaN(queued)) return false;
  return Math.max(0, now - queued) > TAKING_LONG_MS;
}

/** What a job still in line or at work is doing, or that it is slow. */
export function workingSentence(
  job: Pick<JobResponse, 'type' | 'status' | 'queuedAt'>,
  now: number,
): string {
  if (isTakingLong(job.queuedAt, now)) return TAKING_LONG;
  const words = wordsFor(job.type);
  return job.status === 'QUEUED' ? words.queued : words.processing;
}

/** How a finished job ended, in a few words. */
export function outcomeSentence(
  job: Pick<JobResponse, 'type' | 'status'>,
): string {
  const words = wordsFor(job.type);
  return job.status === 'COMPLETED' ? words.completed : words.failed;
}

/** Why a failed job failed, mapped from its code; the job's generic failed sentence when there is nothing more to say. */
export function failureSentence(
  job: Pick<JobResponse, 'type' | 'error'>,
): string {
  const detail = job.error ? FAILURE_SENTENCES[job.error.code] : undefined;
  return detail ?? wordsFor(job.type).failed;
}

/** The one line a finished row shows: the failure's reason, or the success sentence. */
export function endedSentence(
  job: Pick<JobResponse, 'type' | 'status' | 'error'>,
): string {
  return job.status === 'FAILED' ? failureSentence(job) : outcomeSentence(job);
}
