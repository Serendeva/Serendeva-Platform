import * as SecureStore from 'expo-secure-store';
import { api } from '../../../../src/core/api/client';
import { queryClient } from '../../../../src/core/infrastructure/cache/queryClient';
import {
  bootstrapSession,
  endSession,
  establishSession,
  refreshSession,
  resetAuthForTests,
  useAuthStore,
} from '../../../../src/features/auth/store/auth.store';
import {
  bodyOf,
  call,
  fail,
  headersOf,
  mockFetch,
  ok,
  respond,
  type FetchMock,
} from '../../../helpers/http';

const REFRESH_KEY = 'serendeva.auth.refreshToken';
const USER_KEY = 'serendeva.auth.user';

const USER = {
  id: 'usr_1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER' as const,
  isVerified: true,
};

async function storeSession(refreshToken = 'refresh-1'): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(USER));
}

const state = () => useAuthStore.getState();

describe('auth session', () => {
  let fetchMock: FetchMock;

  beforeEach(() => {
    fetchMock = mockFetch();
    resetAuthForTests();
    queryClient.clear();
  });

  describe('bootstrapSession (app launch)', () => {
    it('starts in bootstrapping, so no screen is chosen before the session is checked', () => {
      expect(state().status).toBe('bootstrapping');
    });

    it('goes to unauthenticated without any network call when nothing is stored', async () => {
      await bootstrapSession();

      expect(state()).toMatchObject({
        status: 'unauthenticated',
        user: null,
        accessToken: null,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('restores a stored session by exchanging the refresh token', async () => {
      await storeSession('refresh-1');
      fetchMock.mockResolvedValue(
        ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
      );

      await bootstrapSession();

      const { url, init } = call(fetchMock);
      expect(url).toMatch(/\/auth\/refresh$/);
      expect(bodyOf(init)).toEqual({ refreshToken: 'refresh-1' });
      expect(headersOf(init).Authorization).toBeUndefined();
      expect(state()).toMatchObject({
        status: 'authenticated',
        user: USER,
        accessToken: 'access-2',
      });
      // Rotation: the old refresh token is dead, the new one must be what is kept.
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBe('refresh-2');
    });

    it('signs out and wipes storage when the server rejects the stored token', async () => {
      await storeSession();
      fetchMock.mockResolvedValue(fail(401, 'AUTH_REFRESH_TOKEN_INVALID'));

      await bootstrapSession();

      expect(state()).toMatchObject({
        status: 'unauthenticated',
        user: null,
        accessToken: null,
      });
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBeNull();
      expect(await SecureStore.getItemAsync(USER_KEY)).toBeNull();
    });

    it('keeps the user signed in when launching offline', async () => {
      await storeSession();
      fetchMock.mockRejectedValue(new TypeError('Network request failed'));

      await bootstrapSession();

      expect(state()).toMatchObject({
        status: 'authenticated',
        user: USER,
        accessToken: null,
      });
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBe('refresh-1');
    });

    it('keeps the user signed in when the API is failing (5xx says nothing about the session)', async () => {
      await storeSession();
      fetchMock.mockResolvedValue(fail(503, 'SERVICE_UNAVAILABLE'));

      await bootstrapSession();

      expect(state().status).toBe('authenticated');
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBe('refresh-1');
    });

    it.each([
      ['corrupt JSON', '{not json'],
      ['a user missing required fields', JSON.stringify({ id: 'usr_1' })],
    ])('treats %s in storage as no session', async (_label, storedUser) => {
      await SecureStore.setItemAsync(REFRESH_KEY, 'refresh-1');
      await SecureStore.setItemAsync(USER_KEY, storedUser);

      await bootstrapSession();

      expect(state().status).toBe('unauthenticated');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBeNull();
    });

    it('only restores once even if called again (e.g. a remounted root component)', async () => {
      await storeSession();
      fetchMock.mockResolvedValue(
        ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
      );

      await Promise.all([bootstrapSession(), bootstrapSession()]);
      await bootstrapSession();

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('establishSession (after login or registration)', () => {
    it('stores the refresh token and user, and holds the access token in memory only', async () => {
      await establishSession({
        user: USER,
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
      });

      expect(state()).toMatchObject({
        status: 'authenticated',
        user: USER,
        accessToken: 'access-1',
      });
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBe('refresh-1');
      expect(
        JSON.parse((await SecureStore.getItemAsync(USER_KEY)) ?? ''),
      ).toEqual(USER);

      const everythingStored = (
        SecureStore.setItemAsync as jest.Mock
      ).mock.calls
        .flat()
        .join(' ');
      expect(everythingStored).not.toContain('access-1');
    });
  });

  describe('refreshSession', () => {
    beforeEach(async () => {
      await establishSession({
        user: USER,
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
      });
    });

    it('shares one request between concurrent callers (a reused refresh token revokes the session)', async () => {
      fetchMock.mockResolvedValue(
        ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
      );

      const tokens = await Promise.all([
        refreshSession(),
        refreshSession(),
        refreshSession(),
      ]);

      expect(tokens).toEqual(['access-2', 'access-2', 'access-2']);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('uses the rotated refresh token on the next renewal', async () => {
      fetchMock
        .mockResolvedValueOnce(
          ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
        )
        .mockResolvedValueOnce(
          ok({ accessToken: 'access-3', refreshToken: 'refresh-3' }),
        );

      await refreshSession();
      await refreshSession();

      expect(bodyOf(call(fetchMock, 1).init)).toEqual({
        refreshToken: 'refresh-2',
      });
      expect(state().accessToken).toBe('access-3');
    });

    it('ends the session when the refresh token is rejected', async () => {
      fetchMock.mockResolvedValue(fail(401, 'AUTH_REFRESH_TOKEN_INVALID'));

      await expect(refreshSession()).resolves.toBeNull();

      expect(state().status).toBe('unauthenticated');
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBeNull();
    });

    it('keeps the session through a network failure and can renew afterwards', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
      await expect(refreshSession()).resolves.toBeNull();
      expect(state().status).toBe('authenticated');

      fetchMock.mockResolvedValueOnce(
        ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
      );
      await expect(refreshSession()).resolves.toBe('access-2');
    });
  });

  describe('with the API client', () => {
    it('transparently renews an expired access token for an ordinary request', async () => {
      await establishSession({
        user: USER,
        accessToken: 'access-expired',
        refreshToken: 'refresh-1',
      });
      fetchMock
        .mockResolvedValueOnce(fail(401, 'AUTH_TOKEN_EXPIRED'))
        .mockResolvedValueOnce(
          ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
        )
        .mockResolvedValueOnce(ok({ totalCount: 3 }));

      await expect(api.get('/wardrobe/stats')).resolves.toEqual({
        totalCount: 3,
      });

      expect(call(fetchMock, 1).url).toMatch(/\/auth\/refresh$/);
      expect(headersOf(call(fetchMock, 2).init).Authorization).toBe(
        'Bearer access-2',
      );
    });

    it('signs the user out when a request fails and the session can no longer be renewed', async () => {
      await establishSession({
        user: USER,
        accessToken: 'access-expired',
        refreshToken: 'refresh-revoked',
      });
      fetchMock
        .mockResolvedValueOnce(fail(401, 'AUTH_TOKEN_EXPIRED'))
        .mockResolvedValueOnce(fail(401, 'AUTH_REFRESH_TOKEN_INVALID'));

      await expect(api.get('/wardrobe/stats')).rejects.toMatchObject({
        status: 401,
      });

      expect(state().status).toBe('unauthenticated');
    });

    it('renews first after an offline launch left no access token in memory', async () => {
      await storeSession();
      fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
      await bootstrapSession();

      fetchMock
        .mockResolvedValueOnce(
          ok({ accessToken: 'access-2', refreshToken: 'refresh-2' }),
        )
        .mockResolvedValueOnce(ok({ totalCount: 3 }));
      await api.get('/wardrobe/stats');

      expect(headersOf(call(fetchMock, 2).init).Authorization).toBe(
        'Bearer access-2',
      );
    });
  });

  describe('endSession (sign out)', () => {
    beforeEach(async () => {
      await establishSession({
        user: USER,
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
      });
    });

    it('revokes the refresh token server-side and clears everything local', async () => {
      queryClient.setQueryData(['wardrobe'], [{ id: 'gar_1' }]);
      fetchMock.mockResolvedValue(respond(200, { success: true }));

      await endSession();

      const { url, init } = call(fetchMock);
      expect(url).toMatch(/\/auth\/logout$/);
      expect(bodyOf(init)).toEqual({ refreshToken: 'refresh-1' });
      expect(state()).toMatchObject({
        status: 'unauthenticated',
        user: null,
        accessToken: null,
      });
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBeNull();
      expect(await SecureStore.getItemAsync(USER_KEY)).toBeNull();
      // The next person to sign in on this device must not see this account's cached data.
      expect(queryClient.getQueryData(['wardrobe'])).toBeUndefined();
    });

    it('still signs out locally when the server cannot be reached', async () => {
      fetchMock.mockRejectedValue(new TypeError('Network request failed'));

      await endSession();

      expect(state().status).toBe('unauthenticated');
      expect(await SecureStore.getItemAsync(REFRESH_KEY)).toBeNull();
    });
  });
});
