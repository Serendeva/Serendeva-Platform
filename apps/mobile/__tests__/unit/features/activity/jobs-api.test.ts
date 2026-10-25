import { setApiAuthHandlers } from '../../../../src/core/api/client';
import { jobsApi } from '../../../../src/features/activity/api/jobs.api';
import { TAKING_LONG_MS } from '../../../../src/features/activity/utils/activityCopy';
import { pollWhileActive } from '../../../../src/features/activity/hooks/useJobs';
import { call, mockFetch, ok, type FetchMock } from '../../../helpers/http';

describe('jobs API', () => {
  let fetchMock: FetchMock;
  const sent = () => new URL(call(fetchMock).url);

  beforeEach(() => {
    fetchMock = mockFetch();
    setApiAuthHandlers({
      getAccessToken: () => 'access-1',
      refreshAccessToken: async () => null,
    });
  });

  it('lists one page with the filters as query parameters, and returns the pagination', async () => {
    const pagination = { page: 2, pageSize: 20, total: 25, totalPages: 2 };
    fetchMock.mockResolvedValue(ok([{ id: 'job_1' }], { pagination }));

    const page = await jobsApi.list({
      status: 'active',
      page: 2,
      pageSize: 20,
    });

    expect(sent().pathname).toBe('/api/v1/jobs');
    expect(Object.fromEntries(sent().searchParams)).toEqual({
      status: 'active',
      page: '2',
      pageSize: '20',
    });
    expect(page).toEqual({ items: [{ id: 'job_1' }], pagination });
  });

  it('polls while a job is queued or processing, and stops when none is', () => {
    const recent = new Date().toISOString();
    expect(
      pollWhileActive([{ status: 'QUEUED', queuedAt: recent }]),
    ).toBeGreaterThan(0);
    expect(
      pollWhileActive([{ status: 'PROCESSING', queuedAt: recent }]),
    ).toBeGreaterThan(0);
    expect(pollWhileActive([{ status: 'COMPLETED', queuedAt: recent }])).toBe(
      false,
    );
    expect(pollWhileActive([])).toBe(false);
    expect(pollWhileActive(undefined)).toBe(false);
  });

  it('looks less often once every waiting job is past "taking longer than usual"', () => {
    const now = Date.now();
    const at = (ms: number) => new Date(now - ms).toISOString();
    const fresh = pollWhileActive(
      [{ status: 'QUEUED', queuedAt: at(TAKING_LONG_MS - 1000) }],
      now,
    );
    const stuck = pollWhileActive(
      [{ status: 'QUEUED', queuedAt: at(TAKING_LONG_MS + 1000) }],
      now,
    );
    const mixed = pollWhileActive(
      [
        { status: 'QUEUED', queuedAt: at(TAKING_LONG_MS + 1000) },
        { status: 'PROCESSING', queuedAt: at(1000) },
      ],
      now,
    );
    expect(stuck).toBeGreaterThan(Number(fresh));
    expect(mixed).toBe(fresh);
  });
});
