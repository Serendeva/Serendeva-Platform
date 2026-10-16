/** The slice of `Response` the API client reads. */
export interface FakeResponse {
  readonly status: number;
  readonly ok: boolean;
  readonly json: () => Promise<unknown>;
}

export function respond(status: number, body?: unknown): FakeResponse {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => {
      if (body === undefined)
        throw new SyntaxError('Unexpected end of JSON input');
      return body;
    },
  };
}

export const ok = (data: unknown, meta?: unknown): FakeResponse =>
  respond(200, meta ? { success: true, data, meta } : { success: true, data });

export const fail = (
  status: number,
  code: string,
  message = code,
): FakeResponse =>
  respond(status, {
    success: false,
    error: {
      code,
      message,
      timestamp: '2026-10-03T00:00:00.000Z',
      path: '/test',
    },
  });

export type FetchMock = jest.Mock<Promise<FakeResponse>, [string, RequestInit]>;

/** Replaces global fetch for the current test and returns the mock for assertions. */
export function mockFetch(): FetchMock {
  const fetchMock: FetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

/** The nth call's [url, init], failing loudly if there was no such call. */
export function call(
  fetchMock: FetchMock,
  index = 0,
): { url: string; init: RequestInit } {
  const args = fetchMock.mock.calls[index];
  if (!args) throw new Error(`fetch was not called ${index + 1} time(s)`);
  return { url: args[0], init: args[1] };
}

export function headersOf(init: RequestInit): Record<string, string> {
  return init.headers as Record<string, string>;
}

export function bodyOf(init: RequestInit): unknown {
  return JSON.parse(String(init.body));
}
