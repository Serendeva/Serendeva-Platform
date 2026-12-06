import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client.js';

const jsonResponse = (data: unknown, init?: ResponseInit): Response =>
  new Response(JSON.stringify(data), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });

describe('createApiClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends bearer-authenticated JSON requests and unwraps success envelopes', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 'user-1' } }));
    const api = createApiClient({
      baseUrl: 'http://localhost:3001/api/v1',
      getToken: () => 'access-token',
    });

    const result = await api.post<{ id: string }>('/auth/login', {
      email: 'user@example.com',
      password: 'SecureP@ss123',
    });

    expect(result).toEqual({ id: 'user-1' });
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3001/api/v1/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer access-token',
      },
      body: JSON.stringify({ email: 'user@example.com', password: 'SecureP@ss123' }),
    });
  });

  it('lets the browser set multipart boundaries for FormData requests', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { status: 'PROCESSING' } }));
    const api = createApiClient({ baseUrl: 'http://localhost:3001/api/v1' });
    const form = new FormData();
    form.set('name', 'Blue oxford');
    form.set('image', new Blob(['img']), 'shirt.png');

    await api.form<{ status: string }>('/wardrobe/garments', form);

    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3001/api/v1/wardrobe/garments', {
      method: 'POST',
      credentials: 'include',
      headers: {},
      body: form,
    });
  });

  it('exposes typed auth, wardrobe, and avatar endpoint methods', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { accessToken: 'a', refreshToken: 'r' } }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: [] }))
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { id: 'avatar-1', status: 'READY' } }),
      );
    const api = createApiClient({ baseUrl: 'http://localhost:3001/api/v1' });

    await api.auth.refresh({ refreshToken: 'refresh-token-value' });
    await api.wardrobe.listGarments({ page: 2, pageSize: 10, order: 'asc' });
    await api.avatar.get();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://localhost:3001/api/v1/auth/refresh',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://localhost:3001/api/v1/wardrobe/garments?page=2&pageSize=10&order=asc',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      'http://localhost:3001/api/v1/avatar',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('can send a JSON body with DELETE (account deletion confirms with the password)', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { status: 'PENDING_DELETION' } }, { status: 202 }),
      );
    const api = createApiClient({ baseUrl: 'http://localhost:3001/api/v1', getToken: () => 't' });

    await api.delete('/users/me', { password: 'SecureP@ss123' });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3001/api/v1/users/me',
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ password: 'SecureP@ss123' }),
      }),
    );
  });
});

describe('createApiClient on a 401', () => {
  const unauthorized = (): Response =>
    jsonResponse(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
      { status: 401 },
    );
  const authHeader = (call: unknown[]): unknown =>
    (call[1] as { headers: Record<string, string> }).headers.Authorization;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should renew the token once and retry the request with it', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { totalCount: 1 } }));
    const refreshAccessToken = vi.fn().mockResolvedValue('new-token');
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => 'old-token',
      refreshAccessToken,
    });

    await expect(api.get('/wardrobe/stats')).resolves.toEqual({ totalCount: 1 });
    expect(refreshAccessToken).toHaveBeenCalledOnce();
    expect(authHeader(fetchMock.mock.calls[0] ?? [])).toBe('Bearer old-token');
    expect(authHeader(fetchMock.mock.calls[1] ?? [])).toBe('Bearer new-token');
  });

  it('should reject with the 401 when the session cannot be renewed', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(unauthorized());
    const api = createApiClient({ baseUrl: 'http://api', refreshAccessToken: async () => null });

    await expect(api.get('/wardrobe/stats')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('should not renew for auth routes, so a wrong password is not retried', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(unauthorized());
    const refreshAccessToken = vi.fn();
    const api = createApiClient({ baseUrl: 'http://api', refreshAccessToken });

    await expect(
      api.auth.login({ email: 'vendor@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });
});
