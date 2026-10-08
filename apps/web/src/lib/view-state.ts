/** The slice of a React Query result that decides which state a screen shows. */
export interface ViewStateQuery<TData> {
  readonly status: 'pending' | 'error' | 'success';
  readonly fetchStatus: 'fetching' | 'paused' | 'idle';
  readonly data: TData | undefined;
}

/** A query result as the portal views consume it, so tests can pass plain objects. */
export interface QueryResultLike<TData> extends ViewStateQuery<TData> {
  readonly error: unknown;
  readonly refetch: () => unknown;
}

export type ViewStateName = 'loading' | 'offline' | 'error' | 'empty' | 'ready';

export interface ViewState {
  readonly state: ViewStateName;
  /** Data is on screen but the latest refresh is paused or failed ("Updating when you're back online"). */
  readonly stale: boolean;
}

interface ViewStateOptions<TData> {
  readonly isEmpty?: (data: TData) => boolean;
}

function defaultIsEmpty(data: unknown): boolean {
  return Array.isArray(data) && data.length === 0;
}

/** Existing data is never replaced by an error or an offline notice (AGENTS/DESIGN_SYSTEM.md §7.1). */
export function viewState<TData>(
  query: ViewStateQuery<TData>,
  options?: ViewStateOptions<TData>,
): ViewState {
  const { status, fetchStatus, data } = query;

  if (data === undefined) {
    if (status === 'error') return { state: 'error', stale: false };
    if (fetchStatus === 'paused') return { state: 'offline', stale: false };
    if (status === 'success') return { state: 'empty', stale: false };
    return { state: 'loading', stale: false };
  }

  const isEmpty = options?.isEmpty ?? defaultIsEmpty;
  return {
    state: isEmpty(data) ? 'empty' : 'ready',
    stale: status === 'error' || fetchStatus === 'paused',
  };
}
