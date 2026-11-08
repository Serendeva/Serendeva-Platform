import { ApiClientError } from '@serendeva/api-client';
import { api, setApiAuthHandlers } from '../../../src/core/api/client';
import { describeApiError } from '../../../src/core/api/errors';
import {
  bodyOf,
  call,
  fail,
  headersOf,
  mockFetch,
  ok,
  respond,
  type FetchMock,
} from '../../helpers/http';

const BASE = 'http://localhost:3001/api/v1';

describe('api client', () => {
  let fetchMock: FetchMock;
  let token: string | null;
  let refresh: jest.Mock<Promise<string | null>, []>;

  beforeEach(() => {
    fetchMock = mockFetch();
    token = 'access-1';
    refresh = jest.fn(async () => null);
    setApiAuthHandlers({
      getAccessToken: () => token,
      refreshAccessToken: refresh,
    });
  });

  describe('requests', () => {
    it('sends the bearer token and unwraps the response envelope', async () => {
      fetchMock.mockResolvedValue(ok({ id: 'gar_1' }));

      await expect(api.get('/wardrobe/garments/gar_1')).resolves.toEqual({
        id: 'gar_1',
      });

      const { url, init } = call(fetchMock);
      expect(url).toBe(`${BASE}/wardrobe/garments/gar_1`);
      expect(init.method).toBe('GET');
      expect(headersOf(init).Authorization).toBe('Bearer access-1');
    });

    it('never sends or stores cookies (the API would 403 a cookie-bearing mobile refresh)', async () => {
      fetchMock.mockResolvedValue(ok(null));
      await api.get('/anything');
      expect(call(fetchMock).init.credentials).toBe('omit');
    });

    it('adds the headers a caller asks for, without letting them replace its own', async () => {
      fetchMock.mockResolvedValue(ok({}));

      await api.post('/avatar', undefined, {
        headers: {
          'Idempotency-Key': 'key-1234-abcd',
          Authorization: 'Bearer stolen',
          Accept: 'text/plain',
        },
      });

      const { init } = call(fetchMock);
      expect(headersOf(init)['Idempotency-Key']).toBe('key-1234-abcd');
      expect(headersOf(init).Authorization).toBe('Bearer access-1');
      expect(headersOf(init).Accept).toBe('application/json');
      // Nothing to send means no content type either.
      expect(init.body).toBeUndefined();
      expect(headersOf(init)['Content-Type']).toBeUndefined();
    });

    it('serialises a JSON body with its content type', async () => {
      fetchMock.mockResolvedValue(ok({}));
      await api.post('/calendar/events', { title: 'Wedding' });

      const { init } = call(fetchMock);
      expect(bodyOf(init)).toEqual({ title: 'Wedding' });
      expect(headersOf(init)['Content-Type']).toBe('application/json');
    });

    it('sends a PUT with a JSON body and unwraps the response', async () => {
      fetchMock.mockResolvedValue(ok({ bodyDataConsent: true }));

      await expect(
        api.put('/users/me/consents/body-data', { granted: true }),
      ).resolves.toEqual({ bodyDataConsent: true });

      const { url, init } = call(fetchMock);
      expect(url).toBe(`${BASE}/users/me/consents/body-data`);
      expect(init.method).toBe('PUT');
      expect(bodyOf(init)).toEqual({ granted: true });
      expect(headersOf(init)['Content-Type']).toBe('application/json');
      expect(headersOf(init).Authorization).toBe('Bearer access-1');
    });

    it('leaves Content-Type to the runtime for multipart uploads (it carries the boundary)', async () => {
      fetchMock.mockResolvedValue(ok({}));
      const form = new FormData();
      form.append('name', 'Blue shirt');

      await api.post('/wardrobe/garments', form);

      const { init } = call(fetchMock);
      expect(init.body).toBe(form);
      expect(headersOf(init)['Content-Type']).toBeUndefined();
    });

    it('builds the query string, skipping empty values and encoding the rest', async () => {
      fetchMock.mockResolvedValue(ok([]));
      await api.get('/calendar/events', {
        query: {
          from: '2026-07-07',
          timezone: 'Asia/Colombo',
          page: 2,
          to: undefined,
          q: '',
          flag: false,
          n: null,
        },
      });
      expect(call(fetchMock).url).toBe(
        `${BASE}/calendar/events?from=2026-07-07&timezone=Asia%2FColombo&page=2&flag=false`,
      );
    });

    it('sends no token and never refreshes for auth:false endpoints', async () => {
      token = null;
      fetchMock.mockResolvedValue(fail(401, 'AUTH_INVALID_CREDENTIALS'));

      await expect(
        api.post('/auth/login', {}, { auth: false }),
      ).rejects.toMatchObject({
        code: 'AUTH_INVALID_CREDENTIALS',
      });

      expect(headersOf(call(fetchMock).init).Authorization).toBeUndefined();
      expect(refresh).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('responses', () => {
    it('returns undefined for 204 No Content instead of failing to parse an empty body', async () => {
      fetchMock.mockResolvedValue(respond(204));
      await expect(
        api.delete('/wardrobe/garments/gar_1'),
      ).resolves.toBeUndefined();
    });

    it('returns items with pagination meta from getPage', async () => {
      const pagination = { page: 1, pageSize: 20, total: 47, totalPages: 3 };
      fetchMock.mockResolvedValue(ok([{ id: 'a' }], { pagination }));
      await expect(api.getPage('/wardrobe/garments')).resolves.toEqual({
        items: [{ id: 'a' }],
        pagination,
      });
    });

    it('throws ApiClientError carrying the server code, message and status', async () => {
      fetchMock.mockResolvedValue(
        fail(404, 'GARMENT_NOT_FOUND', "Garment doesn't exist"),
      );

      const error = await api
        .get('/wardrobe/garments/x')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiClientError);
      expect(error).toMatchObject({
        code: 'GARMENT_NOT_FOUND',
        status: 404,
        message: "Garment doesn't exist",
      });
    });

    it('reports a non-JSON error page (e.g. a proxy 502) as INVALID_RESPONSE', async () => {
      fetchMock.mockResolvedValue(respond(502));
      await expect(api.get('/x')).rejects.toMatchObject({
        code: 'INVALID_RESPONSE',
        status: 502,
      });
    });

    it('reports an unreachable server as NETWORK_ERROR', async () => {
      fetchMock.mockRejectedValue(new TypeError('Network request failed'));
      await expect(api.get('/x')).rejects.toMatchObject({
        code: 'NETWORK_ERROR',
        status: 0,
      });
    });

    it('aborts and reports TIMEOUT when the server does not answer in time', async () => {
      jest.useFakeTimers();
      try {
        fetchMock.mockImplementation(
          (_url, init) =>
            new Promise((_resolve, reject) => {
              init.signal?.addEventListener('abort', () =>
                reject(new Error('Aborted')),
              );
            }),
        );

        const pending = api
          .get('/slow', { timeoutMs: 5_000 })
          .catch((e: unknown) => e);
        await jest.advanceTimersByTimeAsync(5_000);

        await expect(pending).resolves.toMatchObject({ code: 'TIMEOUT' });
      } finally {
        jest.useRealTimers();
      }
    });

    it("passes a caller's own cancellation through instead of reporting an API error", async () => {
      const controller = new AbortController();
      const abortError = new Error('Aborted');
      fetchMock.mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(abortError));
          }),
      );

      const pending = api.get('/x', { signal: controller.signal });
      controller.abort();

      await expect(pending).rejects.toBe(abortError);
    });
  });

  describe('session renewal', () => {
    it('renews an expired session and retries the request once with the new token', async () => {
      refresh.mockImplementation(async () => {
        token = 'access-2';
        return 'access-2';
      });
      fetchMock
        .mockResolvedValueOnce(fail(401, 'AUTH_TOKEN_EXPIRED'))
        .mockResolvedValueOnce(ok({ id: 'gar_1' }));

      await expect(api.get('/wardrobe/garments/gar_1')).resolves.toEqual({
        id: 'gar_1',
      });

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(headersOf(call(fetchMock, 1).init).Authorization).toBe(
        'Bearer access-2',
      );
    });

    it('surfaces the 401 without retrying when the session cannot be renewed', async () => {
      fetchMock.mockResolvedValue(fail(401, 'AUTH_TOKEN_EXPIRED'));

      await expect(api.get('/x')).rejects.toMatchObject({
        code: 'AUTH_TOKEN_EXPIRED',
        status: 401,
      });

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not loop when the retried request is rejected again', async () => {
      refresh.mockResolvedValue('access-2');
      fetchMock.mockResolvedValue(fail(401, 'AUTH_TOKEN_EXPIRED'));

      await expect(api.get('/x')).rejects.toMatchObject({ status: 401 });

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('renews before the first attempt when there is no access token in memory', async () => {
      token = null;
      refresh.mockResolvedValue('access-fresh');
      fetchMock.mockResolvedValue(ok({}));

      await api.get('/x');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(headersOf(call(fetchMock).init).Authorization).toBe(
        'Bearer access-fresh',
      );
    });

    it('reuses a token another request already renewed instead of refreshing twice', async () => {
      fetchMock.mockImplementationOnce(async () => {
        token = 'access-renewed-elsewhere'; // a parallel request finished its refresh meanwhile
        return fail(401, 'AUTH_TOKEN_EXPIRED');
      });
      fetchMock.mockResolvedValueOnce(ok({}));

      await api.get('/x');

      expect(refresh).not.toHaveBeenCalled();
      expect(headersOf(call(fetchMock, 1).init).Authorization).toBe(
        'Bearer access-renewed-elsewhere',
      );
    });

    it('does not treat other failures (403, 500) as a reason to refresh', async () => {
      fetchMock.mockResolvedValueOnce(fail(403, 'EMAIL_NOT_VERIFIED'));
      await expect(api.get('/x')).rejects.toMatchObject({
        code: 'EMAIL_NOT_VERIFIED',
      });
      fetchMock.mockResolvedValueOnce(fail(500, 'INTERNAL_ERROR'));
      await expect(api.get('/x')).rejects.toMatchObject({
        code: 'INTERNAL_ERROR',
      });
      expect(refresh).not.toHaveBeenCalled();
    });
  });
});

describe('describeApiError', () => {
  it('prefers a feature-supplied message for a known server code', () => {
    const error = new ApiClientError(
      'AUTH_INVALID_CREDENTIALS',
      'Invalid email or password.',
      401,
    );
    expect(
      describeApiError(error, {
        AUTH_INVALID_CREDENTIALS: 'Incorrect email or password.',
      }),
    ).toBe('Incorrect email or password.');
  });

  it.each([
    ['NETWORK_ERROR', 0, /connection/i],
    ['TIMEOUT', 0, /too long/i],
    ['RATE_LIMITED', 429, /too many attempts/i],
    ['VALIDATION_ERROR', 400, /invalid/i],
    ['INTERNAL_ERROR', 500, /trouble/i],
  ])('words %s by category', (code, status, expected) => {
    expect(
      describeApiError(new ApiClientError(code, 'raw server text', status)),
    ).toMatch(expected);
  });

  it('never shows a raw server message or a non-API error to the user', () => {
    const raw = new ApiClientError(
      'SOMETHING_NEW',
      'PrismaClientKnownRequestError: P2002',
      409,
    );
    expect(describeApiError(raw)).toBe(
      'Something went wrong. Please try again.',
    );
    expect(describeApiError(new TypeError('undefined is not a function'))).toBe(
      'Something went wrong. Please try again.',
    );
  });
});
