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

  it('exposes the vendor profile and api key methods, and the own account (BL-141)', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { id: 'u1', role: 'VENDOR_ADMIN' } }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 'v1' } }))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { apiKey: 'srd_x', createdAt: '2026-12-22T10:00:00.000Z' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const api = createApiClient({ baseUrl: 'http://localhost:3001/api/v1', getToken: () => 't' });

    expect(await api.users.me()).toEqual({ id: 'u1', role: 'VENDOR_ADMIN' });
    expect(await api.vendors.me()).toEqual({ id: 'v1' });
    expect(await api.vendors.createApiKey()).toEqual({
      apiKey: 'srd_x',
      createdAt: '2026-12-22T10:00:00.000Z',
    });
    expect(await api.vendors.revokeApiKey()).toBeUndefined();

    const calls = fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`);
    expect(calls).toEqual([
      'GET http://localhost:3001/api/v1/users/me',
      'GET http://localhost:3001/api/v1/vendors/me',
      'POST http://localhost:3001/api/v1/vendors/me/api-keys',
      'DELETE http://localhost:3001/api/v1/vendors/me/api-keys',
    ]);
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

describe('createApiClient session renewal', () => {
  const unauthorized = (): Response =>
    jsonResponse(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
      { status: 401 },
    );
  const ok = (): Response => jsonResponse({ success: true, data: { totalCount: 1 } });
  const authHeader = (call: unknown[] | undefined): unknown =>
    (call?.[1] as { headers: Record<string, string> } | undefined)?.headers.Authorization;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renews once after a 401 and sends the request again with the new token', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(ok());
    const refreshAccessToken = vi.fn().mockResolvedValue('new-token');
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => 'old-token',
      refreshAccessToken,
    });

    await expect(api.get('/wardrobe/stats')).resolves.toEqual({ totalCount: 1 });
    expect(refreshAccessToken).toHaveBeenCalledOnce();
    expect(authHeader(fetchMock.mock.calls[0])).toBe('Bearer old-token');
    expect(authHeader(fetchMock.mock.calls[1])).toBe('Bearer new-token');
  });

  it('renews before the first request when there is no token yet', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(ok());
    const refreshAccessToken = vi.fn().mockResolvedValue('renewed');
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => null,
      refreshAccessToken,
    });

    await api.get('/wardrobe/stats');

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(authHeader(fetchMock.mock.calls[0])).toBe('Bearer renewed');
  });

  it('uses a token another request already renewed instead of rotating the cookie again', async () => {
    let token = 'old-token';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async () => {
      token = 'renewed-elsewhere';
      return unauthorized();
    });
    fetchMock.mockResolvedValueOnce(ok());
    const refreshAccessToken = vi.fn();
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => token,
      refreshAccessToken,
    });

    await api.get('/wardrobe/stats');

    expect(refreshAccessToken).not.toHaveBeenCalled();
    expect(authHeader(fetchMock.mock.calls[1])).toBe('Bearer renewed-elsewhere');
  });

  it('rejects with the 401 when the session cannot be renewed, without a second renewal', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(unauthorized());
    const refreshAccessToken = vi.fn().mockResolvedValue(null);
    const api = createApiClient({ baseUrl: 'http://api', refreshAccessToken });

    await expect(api.get('/wardrobe/stats')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(refreshAccessToken).toHaveBeenCalledOnce();
  });

  it('never renews for the auth routes that take no token, so a wrong password is final', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(unauthorized());
    const refreshAccessToken = vi.fn();
    const api = createApiClient({ baseUrl: 'http://api', refreshAccessToken });

    await expect(
      api.auth.login({ email: 'vendor@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ status: 401 });
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('fails the request with the renewal error when the refresh could not be made', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const offline = new TypeError('fetch failed');
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => null,
      refreshAccessToken: () => Promise.reject(offline),
    });

    await expect(api.get('/wardrobe/stats')).rejects.toBe(offline);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never renews for logout, which revokes the cookie the renewal would use', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(unauthorized());
    const refreshAccessToken = vi.fn();
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => null,
      refreshAccessToken,
    });

    await expect(api.auth.logout()).rejects.toMatchObject({ status: 401 });
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('never renews for the refresh itself, which would wait on its own renewal for ever', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(unauthorized());
    const refreshAccessToken = vi.fn();
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => null,
      refreshAccessToken,
    });

    await expect(api.auth.refresh()).rejects.toMatchObject({ status: 401 });
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('renews for the auth routes that do take a token, such as change-password', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { success: true } }));
    const refreshAccessToken = vi.fn().mockResolvedValue('renewed');
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => 'expired',
      refreshAccessToken,
    });

    await api.post('/auth/change-password', { currentPassword: 'a', newPassword: 'b' });

    expect(refreshAccessToken).toHaveBeenCalledOnce();
  });
});
