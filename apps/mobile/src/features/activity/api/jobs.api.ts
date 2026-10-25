import type { JobResponse } from '@serendeva/types';
import { api, type Page } from '../../../core/api/client';

/** The API's cap on a page: more than can be active at once. */
export const ACTIVE_PAGE_SIZE = 100;
export const HISTORY_PAGE_SIZE = 20;

export interface JobListParams {
  /** `active` is queued and processing together. One value only; the API takes no list. */
  readonly status?: 'active' | JobResponse['status'];
  readonly type?: JobResponse['type'];
  readonly page: number;
  readonly pageSize: number;
}

/** `GET /jobs` (API_REFERENCE.md §7). There is no retry endpoint: a finished job never changes. */
export const jobsApi = {
  /** The caller's jobs, newest first. */
  list: (
    params: JobListParams,
    signal?: AbortSignal,
  ): Promise<Page<JobResponse>> =>
    api.getPage<JobResponse>('/jobs', {
      signal,
      query: {
        status: params.status,
        type: params.type,
        page: params.page,
        pageSize: params.pageSize,
      },
    }),
};
