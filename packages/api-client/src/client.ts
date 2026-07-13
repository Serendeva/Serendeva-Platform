import type { ApiResponse } from '@serendeva/types';

export interface ApiClientOptions {
  readonly baseUrl: string;
  readonly getToken?: () => string | null | undefined;
}

export class ApiClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/**
 * Thin fetch wrapper that unwraps the standard response envelope
 * ({ success, data } | { success, error }) and attaches the bearer token.
 */
export function createApiClient({ baseUrl, getToken }: ApiClientOptions) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = getToken?.();
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
    const body = (await res.json()) as ApiResponse<T>;
    if (!body.success) {
      throw new ApiClientError(body.error.code, body.error.message, res.status);
    }
    return body.data;
  }

  return {
    get: <T>(path: string): Promise<T> => request<T>(path, { method: 'GET' }),
    post: <T>(path: string, data?: unknown): Promise<T> =>
      request<T>(path, { method: 'POST', body: data ? JSON.stringify(data) : undefined }),
    patch: <T>(path: string, data?: unknown): Promise<T> =>
      request<T>(path, { method: 'PATCH', body: data ? JSON.stringify(data) : undefined }),
    delete: <T>(path: string): Promise<T> => request<T>(path, { method: 'DELETE' }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
