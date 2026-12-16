import type { TryOnOutput } from '@serendeva/types';
import { queryKeys } from '@serendeva/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { isApiError } from '../../../../core/api/errors';
import { pollInterval } from '../../../../core/infrastructure/realtime/realtimeClient';
import { TryOnRemoteDataSource } from '../../data/datasources/TryOnRemoteDataSource';
import { TryOnRepositoryImpl } from '../../data/repositories/TryOnRepositoryImpl';
import type { TryOnResult } from '../../domain/entities/TryOnResult';
import { describeTryOnError } from '../utils/errors';

const repository = new TryOnRepositoryImpl(new TryOnRemoteDataSource());

/** How often to look again while a render is being made, when no live connection will announce it. */
export const RENDER_POLL_MS = 3_000;
/** Stop asking after this long: if the worker is down, polling forever helps nobody. "Check again" stays. */
export const MAX_RENDER_WAIT_MS = 3 * 60_000;

/** Milliseconds until the next look while a render is being made, or false once it has been waited on long enough. */
export function pollDelayWhileRendering(waitedMs: number): number | false {
  return waitedMs < MAX_RENDER_WAIT_MS ? pollInterval(RENDER_POLL_MS) : false;
}

export type TryOnState =
  | { readonly status: 'idle' }
  | { readonly status: 'requesting' }
  | { readonly status: 'rendering' }
  /** The server has try-on switched off (`TRY_ON_UNAVAILABLE`): say so, never spin or offer a retry. */
  | { readonly status: 'unavailable' }
  | { readonly status: 'ready'; readonly result: TryOnResult }
  | { readonly status: 'failed'; readonly message: string };

/**
 * Putting one outfit on the avatar: asks for the render, then follows the job that makes it
 * until the picture is there. The state is local to the outfit: key the caller by outfit id.
 */
export function useTryOn(
  outfitId: string,
  output: TryOnOutput = 'PREVIEW',
): {
  readonly state: TryOnState;
  readonly start: () => void;
  readonly checkAgain: () => void;
} {
  const waitingSince = useRef<number | null>(null);

  const request = useMutation({
    mutationFn: () => repository.requestRender(outfitId, undefined, output),
    onMutate: () => {
      waitingSince.current = Date.now();
    },
  });
  const jobId =
    request.data?.status === 'rendering' ? request.data.jobId : null;

  const progress = useQuery({
    queryKey: queryKeys.tryOn.job(jobId ?? ''),
    enabled: jobId !== null,
    queryFn: ({ signal }) =>
      repository.checkRender(outfitId, jobId ?? '', signal, output),
    refetchInterval: query => {
      if (query.state.data?.status !== 'rendering') return false;
      return pollDelayWhileRendering(
        Date.now() - (waitingSince.current ?? Date.now()),
      );
    },
  });

  const start = () => request.mutate();
  const checkAgain = () => {
    waitingSince.current = Date.now();
    void progress.refetch();
  };

  if (request.isPending)
    return { state: { status: 'requesting' }, start, checkAgain };
  if (request.isError && isApiError(request.error, 'TRY_ON_UNAVAILABLE')) {
    return { state: { status: 'unavailable' }, start, checkAgain };
  }
  if (request.isError) {
    return {
      state: { status: 'failed', message: describeTryOnError(request.error) },
      start,
      checkAgain,
    };
  }
  if (request.data?.status === 'ready') {
    return { state: request.data, start, checkAgain };
  }
  if (jobId === null) return { state: { status: 'idle' }, start, checkAgain };

  // A failed look at progress keeps the last answer; only an empty start is an error.
  if (progress.data === undefined) {
    return {
      state: progress.isError
        ? { status: 'failed', message: describeTryOnError(progress.error) }
        : { status: 'rendering' },
      start,
      checkAgain,
    };
  }
  return { state: progress.data, start, checkAgain };
}
