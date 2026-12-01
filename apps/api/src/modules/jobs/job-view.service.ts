import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  avatarRenderTryOnResultSchema,
  garmentProcessResultSchema,
  JOB_TYPES,
  type JobError,
  type JobResponse,
  type JobResultView,
  type JobStatus,
  type JobType,
  WORKER_ERROR_CODES,
} from '@serendeva/types';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { keysInsideTryOnFolder, tryOnJobFolder } from '../avatar/try-on/try-on-keys';

/** The only ProcessingJob columns the view reads; everything else stays server-side. */
export interface JobRow {
  readonly id: string;
  readonly type: string;
  readonly status: JobStatus;
  readonly entityId: string | null;
  readonly entityType: string | null;
  readonly userId: string | null;
  readonly result: unknown;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly queuedAt: Date;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
}

/** Platform-generated failures carry infrastructure detail in `errorMessage`: never show it. */
const PLATFORM_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  WORKER_FAILED: 'Processing failed. Please try again.',
  TIMED_OUT: 'The job took too long and was cancelled. Please try again.',
  ENQUEUE_FAILED: 'The job could not be started. Please try again.',
  ATTEMPT_ABORTED: 'The request could not be completed. Please try again.',
  // body:measure results the API refused to store (BodyMeasureResultHandler)
  LOW_CONFIDENCE:
    'We could not measure you reliably. Retake both photos in good light, standing straight, with the reference object fully visible.',
  INVALID_MEASUREMENTS: 'The measurements looked wrong. Retake both photos and try again.',
  INVALID_RESULT: 'The scan result could not be used. Please try again.',
  CONSENT_REVOKED: 'Body-data consent is needed to store the result. Nothing was saved.',
  // a result whose files the API refused to promote (ResultAssetsService, docs/decisions/worker-bucket.md)
  RESULT_KEYS_INVALID: 'The result could not be used. Please try again.',
  RESULT_ASSET_MISSING: 'The result could not be used. Please try again.',
};
const GENERIC_FAILURE = 'Processing failed. Please try again.';
const MAX_ERROR_MESSAGE_LENGTH = 300;
const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;
/** Worker domain codes whose messages are written for end users (CONTRACTS_AND_EVENTS.md §4.2). */
const USER_FACING_WORKER_CODES: ReadonlySet<string> = new Set(WORKER_ERROR_CODES);
/** Even a vetted message must not reveal storage paths (e.g. transient body-photo keys). */
const STORAGE_PATH_PATTERN = /users\/|tmp\/|body-photos/i;

type Projector = (row: JobRow) => Promise<JobResultView | null>;

const storedBodyMeasureSchema = z
  .object({ bodyMetricsId: z.string(), confidence: z.number() })
  .strict();

const storedRecommendationSchema = z
  .object({ outfitIds: z.array(z.string()), modelVersion: z.string() })
  .strict();

/**
 * Turns a stored ProcessingJob into the client-safe `JobResponse`. Shared by `GET /jobs` and the
 * future WebSocket gateway so both expose exactly the same thing. Result projection is deny-by-
 * default: a job type must be registered below to expose anything, and nothing here ever returns
 * a raw R2 key, the job payload, or infrastructure error text.
 */
@Injectable()
export class JobViewService {
  private readonly projectors: Partial<Record<JobType, Projector>>;

  constructor(private readonly storage: StorageService) {
    this.projectors = {
      [JOB_TYPES.GARMENT_PROCESS]: (row) => this.projectGarment(row),
      [JOB_TYPES.BODY_MEASURE]: (row) => this.projectBodyMeasure(row),
      [JOB_TYPES.AVATAR_GENERATE]: (row) => this.projectAvatar(row),
      [JOB_TYPES.AVATAR_RENDER_TRY_ON]: (row) => this.projectTryOn(row),
      [JOB_TYPES.OUTFIT_RECOMMEND]: (row) => this.projectRecommendation(row),
    };
  }

  async toResponse(row: JobRow): Promise<JobResponse> {
    const terminal = row.status === 'COMPLETED' || row.status === 'FAILED';
    return {
      id: row.id,
      type: row.type as JobType,
      status: row.status,
      progress: terminal ? 100 : 0,
      entityId: row.entityId,
      entityType: row.entityType,
      result: row.status === 'COMPLETED' ? await this.projectResult(row) : null,
      error: row.status === 'FAILED' ? toError(row) : null,
      queuedAt: row.queuedAt.toISOString(),
      startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
    };
  }

  private async projectResult(row: JobRow): Promise<JobResultView | null> {
    const projector = this.projectors[row.type as JobType];
    return projector ? projector(row) : null;
  }

  private async projectGarment(row: JobRow): Promise<JobResultView | null> {
    const parsed = garmentProcessResultSchema.safeParse(row.result);
    if (!parsed.success) return null;
    const { category, primaryColor } = parsed.data.classification;
    return { garmentId: row.entityId, category, primaryColor };
  }

  /** The handler rewrites the stored result to `{ outfitIds, modelVersion }`; anything else is raw worker output. */
  private async projectRecommendation(row: JobRow): Promise<JobResultView | null> {
    const parsed = storedRecommendationSchema.safeParse(row.result);
    return parsed.success ? { outfitIds: parsed.data.outfitIds } : null;
  }

  /** The handler rewrites the stored result to `{ bodyMetricsId, confidence }`: ids and a score, never the measurements (`GET /users/me/body-metrics` serves those). */
  private async projectBodyMeasure(row: JobRow): Promise<JobResultView | null> {
    const parsed = storedBodyMeasureSchema.safeParse(row.result);
    return parsed.success ? parsed.data : null;
  }

  private async projectAvatar(row: JobRow): Promise<JobResultView | null> {
    return row.entityId ? { avatarId: row.entityId } : null;
  }

  private async projectTryOn(row: JobRow): Promise<JobResultView | null> {
    const parsed = avatarRenderTryOnResultSchema.safeParse(row.result);
    // Without an owner we cannot prove which folder the artifacts belong in: expose nothing.
    if (!parsed.success || row.userId === null) return null;
    // The stored result must be for this job's own outfit (it is saved before the handler checks).
    if (parsed.data.outfitId !== row.entityId) return null;

    const { avatarId, outfitId, previewKey, sceneKey, thumbnailKey } = parsed.data;
    const folder = tryOnJobFolder(row.userId, outfitId, row.id);
    if (!keysInsideTryOnFolder(folder, [previewKey, sceneKey, thumbnailKey])) return null;

    const sign = (key: string | null): Promise<string | null> =>
      key ? this.storage.getSignedUrl(key) : Promise.resolve(null);
    const [previewUrl, sceneUrl, thumbnailUrl] = await Promise.all([
      sign(previewKey),
      sign(sceneKey),
      sign(thumbnailKey),
    ]);
    return { avatarId, outfitId, previewUrl, sceneUrl, thumbnailUrl };
  }
}

function toError(row: JobRow): JobError {
  // Only well-formed codes are echoed; anything else cannot be vouched for.
  const code = row.errorCode && ERROR_CODE_PATTERN.test(row.errorCode) ? row.errorCode : 'UNKNOWN';

  const platformMessage = PLATFORM_ERROR_MESSAGES[code];
  if (platformMessage) return { code, message: platformMessage };

  // Free text is shown only for the closed set of worker codes written for end users, and only
  // if it does not mention a storage path. Everything else (incl. UNKNOWN) gets the generic text.
  const workerMessage = row.errorMessage?.trim();
  const showable =
    USER_FACING_WORKER_CODES.has(code) &&
    workerMessage &&
    !STORAGE_PATH_PATTERN.test(workerMessage);
  return {
    code,
    message: showable ? workerMessage.slice(0, MAX_ERROR_MESSAGE_LENGTH) : GENERIC_FAILURE,
  };
}
