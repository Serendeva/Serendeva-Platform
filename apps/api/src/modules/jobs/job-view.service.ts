import { Injectable } from '@nestjs/common';
import {
  avatarRenderTryOnResultSchema,
  garmentProcessResultSchema,
  JOB_TYPES,
  type JobError,
  type JobResponse,
  type JobResultView,
  type JobStatus,
  type JobType,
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
};
const GENERIC_FAILURE = 'Processing failed. Please try again.';
const MAX_ERROR_MESSAGE_LENGTH = 300;

type Projector = (row: JobRow) => Promise<JobResultView | null>;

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
      [JOB_TYPES.AVATAR_GENERATE]: (row) => this.projectAvatar(row),
      [JOB_TYPES.AVATAR_RENDER_TRY_ON]: (row) => this.projectTryOn(row),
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

  private async projectAvatar(row: JobRow): Promise<JobResultView | null> {
    return row.entityId ? { avatarId: row.entityId } : null;
  }

  private async projectTryOn(row: JobRow): Promise<JobResultView | null> {
    const parsed = avatarRenderTryOnResultSchema.safeParse(row.result);
    // Without an owner we cannot prove which folder the artifacts belong in: expose nothing.
    if (!parsed.success || row.userId === null) return null;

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
  // No code means we cannot vouch for the text either: show only the generic message.
  if (row.errorCode === null) return { code: 'UNKNOWN', message: GENERIC_FAILURE };

  const platformMessage = PLATFORM_ERROR_MESSAGES[row.errorCode];
  if (platformMessage) return { code: row.errorCode, message: platformMessage };

  // A worker domain code: its message is written for end users (OPERATIONS_AND_RELIABILITY.md §3).
  const workerMessage = row.errorMessage?.trim();
  return {
    code: row.errorCode,
    message: workerMessage ? workerMessage.slice(0, MAX_ERROR_MESSAGE_LENGTH) : GENERIC_FAILURE,
  };
}
