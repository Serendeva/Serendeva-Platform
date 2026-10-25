import {
  buildPaginationMeta,
  jobListQuerySchema,
  type JobResponse,
} from '@serendeva/types';
import { fail, ok, type FakeResponse } from './http';

/** What the jobs routes read in the fake backend's state. */
export interface JobsWorld {
  jobs: JobResponse[];
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** An ISO time `ms` before now. */
export function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

let counter = 0;

/** A job as `GET /jobs` returns it: queued a minute ago and still waiting, unless `overrides` say otherwise. */
export function jobRow(overrides: Partial<JobResponse> = {}): JobResponse {
  counter += 1;
  return {
    id: `job_row_${counter}`,
    type: 'garment:process',
    status: 'QUEUED',
    progress: 0,
    entityId: null,
    entityType: null,
    result: null,
    error: null,
    queuedAt: ago(MINUTE_MS),
    startedAt: null,
    completedAt: null,
    ...overrides,
  };
}

/** A job that ended `msAgo` ago (completed unless `overrides` say it failed), after twenty seconds' work. */
export function endedJob(
  overrides: Partial<JobResponse> & { readonly msAgo: number },
): JobResponse {
  const { msAgo, ...rest } = overrides;
  return jobRow({
    status: 'COMPLETED',
    progress: 100,
    queuedAt: ago(msAgo + 30_000),
    startedAt: ago(msAgo + 20_000),
    completedAt: ago(msAgo),
    ...rest,
  });
}

export function newestFirst(jobs: readonly JobResponse[]): JobResponse[] {
  return [...jobs].sort(
    (a, b) => Date.parse(b.queuedAt) - Date.parse(a.queuedAt),
  );
}

/**
 * Six jobs built from the clock, two of them active: a garment being processed (`gar_processing`)
 * and a newer one that failed (`gar_polo`, so its "Try again" is offered), an avatar twelve minutes
 * in line, a failed try-on, a finished daily run, and an avatar made yesterday.
 */
export function seedJobs(): JobResponse[] {
  const failedBy = { code: 'WORKER_FAILED', message: 'Worker exploded' };
  return newestFirst([
    jobRow({
      id: 'job_garment_working',
      status: 'PROCESSING',
      entityId: 'gar_processing',
      queuedAt: ago(4 * MINUTE_MS),
    }),
    endedJob({
      id: 'job_garment_failed',
      status: 'FAILED',
      entityId: 'gar_polo',
      error: failedBy,
      msAgo: 2 * MINUTE_MS,
    }),
    jobRow({
      id: 'job_avatar_waiting',
      type: 'avatar:generate',
      entityId: 'av_1',
      queuedAt: ago(12 * MINUTE_MS),
    }),
    endedJob({
      id: 'job_tryon_failed',
      type: 'avatar:render-try-on',
      status: 'FAILED',
      entityId: 'out_smart',
      error: failedBy,
      msAgo: 3 * HOUR_MS,
    }),
    endedJob({
      id: 'job_daily_done',
      type: 'outfit:recommend',
      msAgo: 5 * HOUR_MS,
    }),
    endedJob({
      id: 'job_avatar_done',
      type: 'avatar:generate',
      entityId: 'av_1',
      msAgo: 30 * HOUR_MS,
    }),
  ]);
}

/**
 * `GET /jobs` (filtered and paginated as the API does, newest first; an unknown `status` or query
 * key is refused) and `GET /jobs/:id` for the jobs in `world.jobs`. Null when the request is not
 * one of those, so the main router can go on to its other job routes.
 */
export function routeJobs(
  world: JobsWorld,
  method: string,
  path: string,
  query: URLSearchParams,
): FakeResponse | null {
  if (method !== 'GET') return null;

  if (path === '/jobs') {
    const input = jobListQuerySchema.safeParse(
      Object.fromEntries(query.entries()),
    );
    if (!input.success) {
      return fail(400, 'VALIDATION_ERROR', 'Validation failed');
    }
    const { status, type, page, pageSize } = input.data;
    const isActive = (job: JobResponse) =>
      job.status === 'QUEUED' || job.status === 'PROCESSING';
    const matching = newestFirst(world.jobs).filter(
      job =>
        (status === undefined ||
          (status === 'active' ? isActive(job) : job.status === status)) &&
        (type === undefined || job.type === type),
    );
    return ok(matching.slice((page - 1) * pageSize, page * pageSize), {
      pagination: buildPaginationMeta(page, pageSize, matching.length),
    });
  }

  const id = /^\/jobs\/([^/]+)$/.exec(path)?.[1];
  const found = world.jobs.find(job => job.id === decodeURIComponent(id ?? ''));
  return found ? ok(found) : null;
}
