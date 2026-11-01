import type { TryOnOutput } from '@serendeva/types';
import type {
  TryOnOutcome,
  TryOnProgress,
} from '../../domain/entities/TryOnResult';
import type { TryOnRepository } from '../../domain/repositories/TryOnRepository';
import type {
  TryOnAnswer,
  TryOnRemoteDataSource,
} from '../datasources/TryOnRemoteDataSource';

const FALLBACK_FAILURE = 'We couldn’t put that outfit on your avatar.';
/** A finished render is read back from the cache; if it is not there, something changed meanwhile. */
const SUPERSEDED_FAILURE =
  'Your avatar or outfit changed while it was being made. Try again.';

/** The 202 answer has a `jobId`; the 200 answer never does. */
function isQueued(
  answer: TryOnAnswer,
): answer is Extract<TryOnAnswer, { jobId: string }> {
  return 'jobId' in answer;
}

export class TryOnRepositoryImpl implements TryOnRepository {
  constructor(private readonly remote: TryOnRemoteDataSource) {}

  async requestRender(
    outfitId: string,
    signal?: AbortSignal,
    output: TryOnOutput = 'PREVIEW',
  ): Promise<TryOnOutcome> {
    const answer = await this.remote.requestRender(outfitId, signal, output);
    if (isQueued(answer)) return { status: 'rendering', jobId: answer.jobId };
    return {
      status: 'ready',
      result: {
        outfitId: answer.outfitId,
        previewUrl: answer.previewUrl,
        ...(output === 'PREVIEW' ? {} : { sceneUrl: answer.sceneUrl }),
      },
    };
  }

  async checkRender(
    outfitId: string,
    jobId: string,
    signal?: AbortSignal,
    output: TryOnOutput = 'PREVIEW',
  ): Promise<TryOnProgress> {
    const job = await this.remote.getJob(jobId, signal);
    if (job.status === 'FAILED') {
      return {
        status: 'failed',
        message: job.error?.message ?? FALLBACK_FAILURE,
      };
    }
    if (job.status !== 'COMPLETED') return { status: 'rendering' };

    // The job's own result carries URLs that go stale once a render is replaced; the cached
    // answer for the outfit is the current one (API_REFERENCE.md §7).
    const outcome = await this.requestRender(outfitId, signal, output);
    return outcome.status === 'ready'
      ? outcome
      : { status: 'failed', message: SUPERSEDED_FAILURE };
  }
}
