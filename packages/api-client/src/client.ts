import type {
  ApiResponse,
  AuthResponse,
  AvatarResponse,
  CreateGarmentInput,
  GarmentResponse,
  ListGarmentsQuery,
  LoginInput,
  RefreshInput,
  RegisterInput,
  ResetPasswordInput,
  ResetPasswordRequestInput,
  UpdateGarmentInput,
  UserProfileResponse,
  VendorApiKeyCreated,
  VendorResponse,
  VerifyEmailInput,
  WardrobeStatsResponse,
} from '@serendeva/types';

export interface ApiClientOptions {
  readonly baseUrl: string;
  readonly getToken?: () => string | null | undefined;
  /**
   * Gets a new access token (the web portal renews through its refresh cookie); `null` means the
   * session is gone, and a rejection fails the request with that error (the refresh could not be
   * made, so the caller may retry). Used before a request when there is no token yet, and once after a 401, then
   * the request is sent again. Never used for the routes that take no token (`TOKENLESS_AUTH_PATHS`),
   * so a wrong password or a failed refresh is not retried.
   */
  readonly refreshAccessToken?: () => Promise<string | null>;
}

/**
 * The auth routes that take no bearer token (API_REFERENCE.md §2). A 401 from one of them is the
 * answer itself, not an expired session. `/auth/resend-verification` and `/auth/change-password`
 * do take a token, so they renew like any other route.
 */
const TOKENLESS_AUTH_PATHS: ReadonlySet<string> = new Set([
  '/auth/register',
  '/auth/login',
  '/auth/google',
  '/auth/refresh',
  '/auth/logout',
  '/auth/verify-email',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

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

type RequestBody = FormData | unknown;

function buildQuery(params?: Record<string, unknown>): string {
  if (!params) return '';

  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      value.forEach((entry) => search.append(key, String(entry)));
      return;
    }
    search.set(key, String(value));
  });

  const query = search.toString();
  return query ? `?${query}` : '';
}

function appendGarmentFields(
  form: FormData,
  input?: CreateGarmentInput | UpdateGarmentInput,
): void {
  if (!input) return;
  if (input.name !== undefined) form.set('name', input.name);
  if (input.category !== undefined) form.set('category', input.category);
  if (input.style !== undefined) form.set('style', input.style);
  if (input.isFavorite !== undefined) form.set('isFavorite', String(input.isFavorite));
  if (input.season !== undefined) {
    input.season.forEach((season) => form.append('season', season));
  }
}

/**
 * Thin fetch wrapper that unwraps the standard response envelope
 * ({ success, data } | { success, error }) and attaches the bearer token.
 */
export function createApiClient({ baseUrl, getToken, refreshAccessToken }: ApiClientOptions) {
  async function request<T>(
    path: string,
    init?: Omit<RequestInit, 'body'> & { readonly body?: RequestBody },
  ): Promise<T> {
    const body = init?.body;
    const isFormData = body instanceof FormData;
    const send = (token: string | null | undefined): Promise<Response> =>
      fetch(`${baseUrl}${path}`, {
        ...init,
        credentials: 'include',
        headers: {
          ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...init?.headers,
        },
        body: isFormData ? body : body === undefined ? undefined : JSON.stringify(body),
      });

    const renew = TOKENLESS_AUTH_PATHS.has(path) ? undefined : refreshAccessToken;
    let token = getToken?.() ?? null;
    let hasRenewed = false;
    // No token yet (a fresh page): renew first instead of sending a request that must fail.
    if (!token && renew) {
      token = await renew();
      hasRenewed = true;
    }
    let res = await send(token);
    if (res.status === 401 && renew && !hasRenewed) {
      // Another request may have renewed while this one was in flight: use its token rather than
      // rotating the refresh token again.
      const current = getToken?.() ?? null;
      const next = current && current !== token ? current : await renew();
      if (next && next !== token) res = await send(next);
    }
    if (res.status === 204) return undefined as T;

    const responseBody = (await res.json()) as ApiResponse<T>;
    if (!responseBody.success) {
      throw new ApiClientError(responseBody.error.code, responseBody.error.message, res.status);
    }
    return responseBody.data;
  }

  const get = <T>(path: string): Promise<T> => request<T>(path, { method: 'GET' });
  const post = <T>(path: string, data?: unknown): Promise<T> =>
    request<T>(path, { method: 'POST', body: data });
  const patch = <T>(path: string, data?: unknown): Promise<T> =>
    request<T>(path, { method: 'PATCH', body: data });
  const remove = <T>(path: string, data?: unknown): Promise<T> =>
    request<T>(path, { method: 'DELETE', body: data });
  const form = <T>(path: string, data: FormData): Promise<T> =>
    request<T>(path, { method: 'POST', body: data });

  return {
    get,
    post,
    patch,
    delete: remove,
    form,
    auth: {
      login: (input: LoginInput): Promise<AuthResponse> => post<AuthResponse>('/auth/login', input),
      register: (input: RegisterInput): Promise<AuthResponse> =>
        post<AuthResponse>('/auth/register', input),
      refresh: (input?: RefreshInput): Promise<{ accessToken: string; refreshToken: string }> =>
        post<{ accessToken: string; refreshToken: string }>('/auth/refresh', input ?? {}),
      logout: (input?: RefreshInput): Promise<{ success: true }> =>
        post<{ success: true }>('/auth/logout', input ?? {}),
      verifyEmail: (input: VerifyEmailInput): Promise<{ success: true }> =>
        post<{ success: true }>('/auth/verify-email', input),
      forgotPassword: (input: ResetPasswordRequestInput): Promise<{ success: true }> =>
        post<{ success: true }>('/auth/forgot-password', input),
      resetPassword: (input: ResetPasswordInput): Promise<{ success: true }> =>
        post<{ success: true }>('/auth/reset-password', input),
      resendVerification: (): Promise<{ success: true }> =>
        post<{ success: true }>('/auth/resend-verification', {}),
    },
    wardrobe: {
      listGarments: (query?: Partial<ListGarmentsQuery>): Promise<readonly GarmentResponse[]> =>
        get<readonly GarmentResponse[]>(`/wardrobe/garments${buildQuery(query)}`),
      getGarment: (id: string): Promise<GarmentResponse> =>
        get<GarmentResponse>(`/wardrobe/garments/${id}`),
      createGarment: (input: CreateGarmentInput, image: Blob): Promise<GarmentResponse> => {
        const payload = new FormData();
        appendGarmentFields(payload, input);
        payload.set('image', image);
        return form<GarmentResponse>('/wardrobe/garments', payload);
      },
      updateGarment: (id: string, input: UpdateGarmentInput): Promise<GarmentResponse> =>
        patch<GarmentResponse>(`/wardrobe/garments/${id}`, input),
      deleteGarment: (id: string): Promise<void> => remove<void>(`/wardrobe/garments/${id}`),
      get3d: (id: string): Promise<{ meshUrl: null; thumbnailUrl: null; available: false }> =>
        get<{ meshUrl: null; thumbnailUrl: null; available: false }>(`/wardrobe/garments/${id}/3d`),
      stats: (): Promise<WardrobeStatsResponse> => get<WardrobeStatsResponse>('/wardrobe/stats'),
    },
    avatar: {
      get: (): Promise<AvatarResponse> => get<AvatarResponse>('/avatar'),
      create: (photos?: {
        readonly frontPhoto?: Blob;
        readonly sidePhoto?: Blob;
      }): Promise<AvatarResponse> => {
        const payload = new FormData();
        if (photos?.frontPhoto) payload.set('frontPhoto', photos.frontPhoto);
        if (photos?.sidePhoto) payload.set('sidePhoto', photos.sidePhoto);
        return form<AvatarResponse>('/avatar', payload);
      },
      delete: (): Promise<void> => remove<void>('/avatar'),
    },
    users: {
      /** The signed-in account, role included (`GET /users/me`). */
      me: (): Promise<UserProfileResponse> => get<UserProfileResponse>('/users/me'),
    },
    vendors: {
      me: (): Promise<VendorResponse> => get<VendorResponse>('/vendors/me'),
      /** The plaintext key is in this answer only; a previous key stops working at once. */
      createApiKey: (): Promise<VendorApiKeyCreated> =>
        post<VendorApiKeyCreated>('/vendors/me/api-keys'),
      revokeApiKey: (): Promise<void> => remove<void>('/vendors/me/api-keys'),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
