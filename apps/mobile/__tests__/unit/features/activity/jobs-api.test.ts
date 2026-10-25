import { setApiAuthHandlers } from '../../../../src/core/api/client';
import { jobsApi } from '../../../../src/features/activity/api/jobs.api';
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
    expect(pollWhileActive([{ status: 'QUEUED' }])).toBeGreaterThan(0);
    expect(pollWhileActive([{ status: 'PROCESSING' }])).toBeGreaterThan(0);
    expect(
      pollWhileActive([{ status: 'COMPLETED' }, { status: 'FAILED' }]),
    ).toBe(false);
    expect(pollWhileActive([])).toBe(false);
    expect(pollWhileActive(undefined)).toBe(false);
  });
});
