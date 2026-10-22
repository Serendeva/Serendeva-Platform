import type {
  JobResponse,
  TryOnQueuedResponse,
  TryOnRenderResponse,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';

/** `POST /avatar/try-on` answers 200 with a made render, or 202 with the job making it. */
export type TryOnAnswer = TryOnRenderResponse | TryOnQueuedResponse;

export class TryOnRemoteDataSource {
  /** Only the preview picture is asked for: the 3D scene has no viewer on this screen yet. */
  requestRender(outfitId: string, signal?: AbortSignal): Promise<TryOnAnswer> {
    return api.post<TryOnAnswer>(
      '/avatar/try-on',
      { outfitId, output: 'PREVIEW' },
      { signal },
    );
  }

  getJob(jobId: string, signal?: AbortSignal): Promise<JobResponse> {
    return api.get<JobResponse>(`/jobs/${encodeURIComponent(jobId)}`, {
      signal,
    });
  }
}
