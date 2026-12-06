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
  VerifyEmailInput,
  WardrobeStatsResponse,
} from '@serendeva/types';

export interface ApiClientOptions {
  readonly baseUrl: string;
  readonly getToken?: () => string | null | undefined;
  /**
   * Called when a request gets a 401, to get a new access token (the web portal renews through its
   * refresh cookie). The request is retried once with it; `null` means the session is gone. Never
   * used for `/auth/*` routes, so a failed sign-in or refresh is not retried.
   */
  readonly refreshAccessToken?: () => Promise<string | null>;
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

    let res = await send(getToken?.());
    if (res.status === 401 && refreshAccessToken && !path.startsWith('/auth/')) {
      const renewed = await refreshAccessToken();
      if (renewed) res = await send(renewed);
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
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
