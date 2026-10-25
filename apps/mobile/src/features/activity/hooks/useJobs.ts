import { queryKeys } from '@serendeva/api-client';
import type { JobResponse } from '@serendeva/types';
import { useFocusEffect } from '@react-navigation/native';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import type { Page } from '../../../core/api/client';
import { pollInterval } from '../../../core/infrastructure/realtime/realtimeClient';
import { ACTIVE_PAGE_SIZE, HISTORY_PAGE_SIZE, jobsApi } from '../api/jobs.api';
import { isWorking } from '../utils/splitJobs';

/** How often to look at jobs still going (slower while connected: `job:completed` refreshes them too). */
export const ACTIVE_POLL_MS = 5_000;

export interface ActiveJobs {
  readonly jobs: readonly JobResponse[];
  readonly total: number;
}

/** Poll while anything is active; stop as soon as nothing is. */
export function pollWhileActive(
  jobs: readonly Pick<JobResponse, 'status'>[] | undefined,
): number | false {
  return jobs?.some(isWorking) ? pollInterval(ACTIVE_POLL_MS) : false;
}

/** Reads again each time the screen comes back into view; the first focus is skipped (mounting just read). */
export function useRefetchOnFocus(refetch: () => unknown): void {
  const isFirstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (isFirstFocus.current) {
        isFirstFocus.current = false;
        return;
      }
      void refetch();
    }, [refetch]),
  );
}

/** The jobs that are queued or being worked on. Polls while there are any. */
export function useActiveJobs(): UseQueryResult<ActiveJobs> {
  const query = useQuery({
    queryKey: queryKeys.jobs.active(),
    queryFn: async ({ signal }): Promise<ActiveJobs> => {
      const page = await jobsApi.list(
        { status: 'active', page: 1, pageSize: ACTIVE_PAGE_SIZE },
        signal,
      );
      return {
        jobs: page.items,
        total: page.pagination?.total ?? page.items.length,
      };
    },
    refetchInterval: current => pollWhileActive(current.state.data?.jobs),
  });
  useRefetchOnFocus(query.refetch);
  return query;
}

function nextPage(last: Page<JobResponse>): number | undefined {
  const pagination = last.pagination;
  if (!pagination) return undefined;
  return pagination.page < pagination.totalPages
    ? pagination.page + 1
    : undefined;
}

/** Every job, newest first, a page at a time. */
export function useJobHistory(): UseInfiniteQueryResult<
  InfiniteData<Page<JobResponse>>
> {
  const query = useInfiniteQuery({
    queryKey: queryKeys.jobs.history(),
    queryFn: ({ pageParam, signal }) =>
      jobsApi.list({ page: pageParam, pageSize: HISTORY_PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });
  useRefetchOnFocus(query.refetch);
  return query;
}

/**
 * When a job that was active is no longer (a poll saw it end), the history is read again: it was
 * read while the job was still going, so would otherwise lose it from both lists.
 */
export function useRefreshHistoryWhenJobsEnd(
  active: readonly JobResponse[] | undefined,
): void {
  const queryClient = useQueryClient();
  const previous = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (active === undefined) return;
    const ids = new Set(active.map(job => job.id));
    const before = previous.current;
    previous.current = ids;
    if (before && [...before].some(id => !ids.has(id))) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.jobs.history(),
      });
    }
  }, [active, queryClient]);
}
