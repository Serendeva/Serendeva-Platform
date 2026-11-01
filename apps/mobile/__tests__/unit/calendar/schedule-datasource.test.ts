import { setApiAuthHandlers } from '../../../src/core/api/client';
import { CalendarRemoteDataSource } from '../../../src/features/calendar/data/datasources/CalendarRemoteDataSource';
import {
  bodyOf,
  call,
  mockFetch,
  ok,
  respond,
  type FetchMock,
} from '../../helpers/http';

const RANGE = { from: '2026-11-07', to: '2026-12-13' };
const pages = (page: number, totalPages: number) => ({
  pagination: { page, pageSize: 100, total: 0, totalPages },
});

describe('schedule data source', () => {
  let fetchMock: FetchMock;
  const remote = new CalendarRemoteDataSource();

  beforeEach(() => {
    fetchMock = mockFetch();
    setApiAuthHandlers({
      getAccessToken: () => 'access-1',
      refreshAccessToken: async () => null,
    });
  });

  it('asks for the window, a hundred a page, and reads every page', async () => {
    fetchMock
      .mockResolvedValueOnce(ok([{ scheduleId: 'a' }], pages(1, 2)))
      .mockResolvedValueOnce(ok([{ scheduleId: 'b' }], pages(2, 2)));

    const rows = await remote.schedule(RANGE);

    expect(rows.map(row => row.scheduleId)).toEqual(['a', 'b']);
    const url = new URL(call(fetchMock).url);
    expect(url.pathname).toBe('/api/v1/schedule');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      ...RANGE,
      page: '1',
      pageSize: '100',
    });
    expect(new URL(call(fetchMock, 1).url).searchParams.get('page')).toBe('2');
  });

  it('takes an answer with no page information as the only page', async () => {
    fetchMock.mockResolvedValue(ok([{ scheduleId: 'a' }]));

    await remote.schedule(RANGE);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops after five pages however many there are', async () => {
    fetchMock.mockImplementation(async () => ok([{}], pages(1, 50)));

    await remote.schedule(RANGE);

    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('posts the plan, and refuses what the shared schema refuses without calling', async () => {
    fetchMock.mockResolvedValue(respond(201, { success: true, data: {} }));
    const plan = {
      outfitId: 'out_1',
      date: '2026-11-08',
      calendarEventId: 'e',
    };

    await remote.createPlan(plan);
    await expect(
      remote.createPlan({ ...plan, date: '2026-02-30' }),
    ).rejects.toThrow();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodyOf(call(fetchMock).init)).toEqual(plan);
  });

  it('deletes an entry by id', async () => {
    fetchMock.mockResolvedValue(respond(204));

    await remote.deletePlan('sch_1');

    const { url, init } = call(fetchMock);
    expect([new URL(url).pathname, init.method]).toEqual([
      '/api/v1/schedule/sch_1',
      'DELETE',
    ]);
  });
});
