import type {
  TryOnOutput,
  JobResponse,
  TryOnQueuedResponse,
  TryOnRenderResponse,
} from '@serendeva/types';
import { api } from '../../../../core/api/client';

/** `POST /avatar/try-on` answers 200 with a made render, or 202 with the job making it. */
export type TryOnAnswer = TryOnRenderResponse | TryOnQueuedResponse;

export class TryOnRemoteDataSource {
  /** Preview first; request BOTH explicitly when the person opens the 3D look. */
  requestRender(
    outfitId: string,
    signal?: AbortSignal,
    output: TryOnOutput = 'PREVIEW',
  ): Promise<TryOnAnswer> {
    return api.post<TryOnAnswer>(
      '/avatar/try-on',
      { outfitId, output },
      { signal },
    );
  }

  getJob(jobId: string, signal?: AbortSignal): Promise<JobResponse> {
    return api.get<JobResponse>(`/jobs/${encodeURIComponent(jobId)}`, {
      signal,
    });
  }
}
