import { JOB_TYPES } from '@serendeva/types';

export const BODY_MEASURE_JOB_TYPE = JOB_TYPES.BODY_MEASURE;

/**
 * Every job type that can stage body photos under `bodyPhotoFolder(userId, jobId)`: a body scan
 * (`POST /users/me/body-metrics/detect`) and a photo avatar (`POST /avatar` with photos). Their photos
 * are deleted when the job ends (`BodyPhotoCleanupListener`).
 */
export const JOB_TYPES_WITH_BODY_PHOTOS: readonly string[] = [
  JOB_TYPES.BODY_MEASURE,
  JOB_TYPES.AVATAR_GENERATE,
];

/** What the 202 tells the client to expect (OPERATIONS_AND_RELIABILITY.md §1: a scan takes 10-30 s). */
export const BODY_DETECT_ESTIMATED_SECONDS = 20;

/**
 * A scan still running / waiting this long is presumed lost, so it stops holding the user's one active
 * slot. Same bounds the try-on request path and the nightly sweep use (platform.constants.ts); the
 * alert threshold for `body:measure` is 120 s, far below "never coming back".
 */
export const BODY_DETECT_STALE_PROCESSING_MS = 15 * 60_000;
export const BODY_DETECT_STALE_QUEUED_MS = 60 * 60_000;

/**
 * Below this the scan is rejected instead of overwriting the user's measurements with a guess.
 * A starting point: tune it against the confidence the real worker reports (nothing in the docs fixes it).
 */
export const BODY_DETECT_MIN_CONFIDENCE = 0.5;

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/**
 * The transient R2 folder of one scan (CONTRACTS_AND_EVENTS.md §6). Refuses odd ids: this string is
 * handed to a delete-by-prefix, and a prefix that is too short would delete other people's photos.
 */
export function bodyPhotoFolder(userId: string, jobId: string): string {
  if (!SAFE_ID.test(userId) || !SAFE_ID.test(jobId)) {
    throw new Error('Refusing to build a body-photo path from an odd id');
  }
  return `tmp/body-photos/${userId}/${jobId}/`;
}
