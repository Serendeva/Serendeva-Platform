import type { TryOnOutput } from '@serendeva/types';
import type { TryOnOutcome, TryOnProgress } from '../entities/TryOnResult';

export interface TryOnRepository {
  /** Dress the avatar in the outfit: the picture at once if it is already made, else a job. */
  requestRender(
    outfitId: string,
    signal?: AbortSignal,
    output?: TryOnOutput,
  ): Promise<TryOnOutcome>;
  /** Where the job making the outfit's render stands; the picture once it is done. */
  checkRender(
    outfitId: string,
    jobId: string,
    signal?: AbortSignal,
    output?: TryOnOutput,
  ): Promise<TryOnProgress>;
}
