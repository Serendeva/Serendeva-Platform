import { ApiClientError } from '@serendeva/api-client';
import type { ApiResponse, PaginationMeta } from '@serendeva/types';
import { env } from '../infrastructure/env/env';

/** Client-side failure codes, alongside the server's own `error.code` values (API_DESIGN.md §12). */
export const CLIENT_ERROR_CODES = {
  NETWORK: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
} as const;

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * How the client gets and renews credentials. Supplied by the auth feature at startup
 * (`setApiAuthHandlers`) so that `core/` never imports from `features/` (MOBILE_ARCHITECTURE.md §4).
 */
export interface ApiAuthHandlers {
  readonly getAccessToken: () => string | null;
  /** Renews the session; resolves the new access token, or null if it cannot be renewed right now. */
  readonly refreshAccessToken: () => Promise<string | null>;
}

let authHandlers: ApiAuthHandlers = {
  getAccessToken: () => null,
  refreshAccessToken: async () => null,
};

export function setApiAuthHandlers(handlers: ApiAuthHandlers): void {
  authHandlers = handlers;
}

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  readonly query?: Readonly<Record<string, QueryValue>>;
  /** false for endpoints that take no bearer token (login, register, refresh). Default true. */
  readonly auth?: boolean;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  /** Extra request headers, e.g. `Idempotency-Key`. They never replace the ones the client sets itself. */
  readonly headers?: Readonly<Record<string, string>>;
}

interface InternalRequest extends RequestOptions {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** A plain value is sent as JSON; FormData is sent as multipart. */
  readonly body?: unknown;
}

export interface Page<T> {
  readonly items: T[];
  readonly pagination: PaginationMeta | null;
}

function buildUrl(
  path: string,
  query?: Readonly<Record<string, QueryValue>>,
): string {
  const params = Object.entries(query ?? {})
    .filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    )
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    );
  return `${env.apiUrl}${path}${params.length > 0 ? `?${params.join('&')}` : ''}`;
}

async function send(
  request: InternalRequest,
  url: string,
  token: string | null,
): Promise<Response> {
  const isMultipart =
    typeof FormData !== 'undefined' && request.body instanceof FormData;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onCallerAbort = (): void => controller.abort();
  request.signal?.addEventListener('abort', onCallerAbort);

  try {
    return await fetch(url, {
      method: request.method,
      headers: {
        ...request.headers,
        Accept: 'application/json',
        // For multipart the runtime must set Content-Type itself (it carries the boundary).
        ...(request.body !== undefined &&
          !isMultipart && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body:
        request.body === undefined
          ? undefined
          : isMultipart
            ? (request.body as FormData)
            : JSON.stringify(request.body),
      // The API also sets a refresh-token COOKIE for the web client. React Native would store
      // and resend it, and the API's CSRF guard rejects cookie-bearing refreshes that lack the
      // web Origin header (403). Mobile authenticates with bearer/body tokens only, so it must
      // stay cookie-free.
      credentials: 'omit',
      signal: controller.signal,
    });
  } catch (err) {
    if (request.signal?.aborted) throw err; // the caller cancelled; not an API failure
    throw timedOut
      ? new ApiClientError(
          CLIENT_ERROR_CODES.TIMEOUT,
          'The request timed out.',
          0,
        )
      : new ApiClientError(
          CLIENT_ERROR_CODES.NETWORK,
          'Could not reach the server.',
          0,
        );
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener('abort', onCallerAbort);
  }
}

async function parse<T>(
  res: Response,
): Promise<{ data: T; meta?: { pagination?: PaginationMeta } }> {
  if (res.status === 204) return { data: undefined as T };

  let body: ApiResponse<T> | null;
  try {
    body = (await res.json()) as ApiResponse<T> | null;
  } catch {
    body = null;
  }

  if (body && body.success === false) {
    throw new ApiClientError(body.error.code, body.error.message, res.status);
  }
  if (!res.ok || !body || body.success !== true) {
    throw new ApiClientError(
      CLIENT_ERROR_CODES.INVALID_RESPONSE,
      `Unexpected response from the server (HTTP ${res.status}).`,
      res.status,
    );
  }
  return { data: body.data, meta: body.meta };
}

async function request<T>(
  path: string,
  req: InternalRequest,
): Promise<{ data: T; meta?: { pagination?: PaginationMeta } }> {
  const url = buildUrl(path, req.query);
  const useAuth = req.auth !== false;

  // No token in memory yet (cold start, or the launch-time refresh failed offline): renew first
  // rather than sending a request that is certain to come back 401.
  let token = useAuth
    ? (authHandlers.getAccessToken() ??
      (await authHandlers.refreshAccessToken()))
    : null;
  let res = await send(req, url, token);

  if (res.status === 401 && useAuth) {
    // Another request may have renewed the session while this one was in flight; if so, reuse
    // that token instead of rotating the refresh token a second time.
    const current = authHandlers.getAccessToken();
    token =
      current && current !== token
        ? current
        : await authHandlers.refreshAccessToken();
    if (token) res = await send(req, url, token);
  }

  return parse<T>(res);
}

/**
 * The app's HTTP client. Unwraps the standard response envelope, attaches the bearer token,
 * and transparently renews an expired session once before giving up.
 *
 * Written here rather than reusing `createApiClient` from `@serendeva/api-client` because
 * mobile needs things that one does not do: 401 -> refresh -> retry, multipart uploads,
 * 204 responses, pagination meta, timeouts, and cookie-free requests. Errors are still the
 * shared `ApiClientError`, so `instanceof` checks work across both.
 */
export const api = {
  get: async <T>(path: string, options?: RequestOptions): Promise<T> =>
    (await request<T>(path, { ...options, method: 'GET' })).data,

  /** For list endpoints: the items plus the `meta.pagination` block. */
  getPage: async <T>(
    path: string,
    options?: RequestOptions,
  ): Promise<Page<T>> => {
    const { data, meta } = await request<T[]>(path, {
      ...options,
      method: 'GET',
    });
    return { items: data, pagination: meta?.pagination ?? null };
  },

  post: async <T>(
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> =>
    (await request<T>(path, { ...options, method: 'POST', body })).data,

  put: async <T>(
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> =>
    (await request<T>(path, { ...options, method: 'PUT', body })).data,

  patch: async <T>(
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> =>
    (await request<T>(path, { ...options, method: 'PATCH', body })).data,

  /** `body` is for the few deletes that must prove who is asking, e.g. closing an account. */
  delete: async <T = void>(
    path: string,
    options?: RequestOptions & { readonly body?: unknown },
  ): Promise<T> =>
    (await request<T>(path, { ...options, method: 'DELETE' })).data,
};
