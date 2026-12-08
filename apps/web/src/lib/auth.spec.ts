import { ApiClientError } from '@serendeva/api-client';
import { describe, expect, it, vi } from 'vitest';
import { createSessionStore, removeLegacyTokens } from './auth';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

const refused = (): ApiClientError =>
  new ApiClientError('AUTH_REFRESH_TOKEN_INVALID', 'Refresh token invalid', 401);

/** A refresh the test settles by hand, to put sign-in and sign-out in the middle of it. */
function deferredRefresh(): {
  refresh: () => Promise<{ accessToken: string }>;
  succeed: (token: string) => void;
  fail: (error?: Error) => void;
} {
  let resolve: (value: { accessToken: string }) => void = () => undefined;
  let reject: (reason: Error) => void = () => undefined;
  const promise = new Promise<{ accessToken: string }>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {
    refresh: () => promise,
    succeed: (token) => resolve({ accessToken: token }),
    fail: (error = refused()) => reject(error),
  };
}

describe('createSessionStore', () => {
  it('should hold the access token in memory until cleared', () => {
    const store = createSessionStore();
    store.setSession({ accessToken: 'access-token' });
    expect(store.getAccessToken()).toBe('access-token');

    store.clear();
    expect(store.getAccessToken()).toBeNull();
  });

  it('should share one refresh call between renewals made at the same time', async () => {
    const store = createSessionStore();
    const refresh = vi.fn().mockResolvedValue({ accessToken: 'renewed' });

    const results = await Promise.all([
      store.renew(refresh),
      store.renew(refresh),
      store.renew(refresh),
    ]);

    expect(results).toEqual(['renewed', 'renewed', 'renewed']);
    expect(refresh).toHaveBeenCalledOnce();
    expect(store.getAccessToken()).toBe('renewed');
  });

  it('should refresh again once the previous renewal has finished', async () => {
    const store = createSessionStore();
    const refresh = vi
      .fn()
      .mockResolvedValueOnce({ accessToken: 'first' })
      .mockResolvedValueOnce({ accessToken: 'second' });

    await store.renew(refresh);
    await expect(store.renew(refresh)).resolves.toBe('second');
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('should refresh again after a refresh that failed at once', async () => {
    const store = createSessionStore();
    const throwsAtOnce = (): Promise<{ accessToken: string }> => {
      throw refused();
    };

    await expect(store.renew(throwsAtOnce)).resolves.toBeNull();
    await expect(store.renew(async () => ({ accessToken: 'later' }))).resolves.toBe('later');
  });

  it('should run every refresh through runExclusive, so other tabs wait their turn', async () => {
    let exclusiveRuns = 0;
    const runExclusive = <T>(task: () => Promise<T>): Promise<T> => {
      exclusiveRuns += 1;
      return task();
    };
    const store = createSessionStore({ runExclusive });

    await store.renew(async () => ({ accessToken: 'renewed' }));

    expect(exclusiveRuns).toBe(1);
  });

  it('should end the session and say so when the refresh is refused', async () => {
    const onSessionEnded = vi.fn();
    const store = createSessionStore({ onSessionEnded });
    store.setSession({ accessToken: 'stale' });

    await expect(store.renew(() => Promise.reject(refused()))).resolves.toBeNull();
    expect(store.getAccessToken()).toBeNull();
    expect(onSessionEnded).toHaveBeenCalledOnce();
  });

  it('should keep the session and pass the error on when the refresh fails for another reason', async () => {
    const onSessionEnded = vi.fn();
    const store = createSessionStore({ onSessionEnded });
    store.setSession({ accessToken: 'still-mine' });

    for (const error of [
      new TypeError('fetch failed'),
      new ApiClientError('INTERNAL_ERROR', 'Bad gateway', 502),
    ]) {
      // The request fails with this error rather than a 401, so React Query retries it.
      await expect(store.renew(() => Promise.reject(error))).rejects.toBe(error);
    }

    expect(onSessionEnded).not.toHaveBeenCalled();
    expect(store.getAccessToken()).toBe('still-mine');
  });

  it('should not bring the token back when sign-out happens during a renewal', async () => {
    const store = createSessionStore();
    const refresh = deferredRefresh();
    const renewal = store.renew(refresh.refresh);

    store.clear();
    refresh.succeed('late-token');
    await renewal;

    expect(store.getAccessToken()).toBeNull();
  });

  it('should keep a fresh sign-in when an older renewal fails afterwards', async () => {
    const onSessionEnded = vi.fn();
    const store = createSessionStore({ onSessionEnded });
    const refresh = deferredRefresh();
    const renewal = store.renew(refresh.refresh);

    store.setSession({ accessToken: 'fresh-login' });
    refresh.fail();
    await renewal;

    expect(store.getAccessToken()).toBe('fresh-login');
    expect(onSessionEnded).not.toHaveBeenCalled();
  });
});

describe('endSession', () => {
  it('should wait for a renewal in flight before logging out', async () => {
    const order: string[] = [];
    const store = createSessionStore();
    const refresh = deferredRefresh();
    void store.renew(async () => {
      const pair = await refresh.refresh();
      order.push('refresh done');
      return pair;
    });
    const logout = vi.fn(async () => {
      order.push('logout');
    });

    const ending = store.endSession(logout);
    refresh.succeed('renewed');
    await ending;

    expect(order).toEqual(['refresh done', 'logout']);
    expect(store.getAccessToken()).toBeNull();
  });

  it('should still log out after a renewal that failed for another reason', async () => {
    const store = createSessionStore();
    store.setSession({ accessToken: 'mine' });
    await expect(
      store.renew(() => Promise.reject(new TypeError('fetch failed'))),
    ).rejects.toThrow();
    const logout = vi.fn(async () => undefined);

    await store.endSession(logout);

    expect(logout).toHaveBeenCalledOnce();
    expect(store.getAccessToken()).toBeNull();
  });

  it('should log out under the cross-tab lock, like a refresh', async () => {
    const locked: string[] = [];
    const runExclusive = async <T>(task: () => Promise<T>): Promise<T> => {
      locked.push('acquired');
      const result = await task();
      locked.push('released');
      return result;
    };
    const store = createSessionStore({ runExclusive });

    await store.endSession(async () => {
      locked.push('logout');
    });

    expect(locked).toEqual(['acquired', 'logout', 'released']);
  });

  it('should keep the user signed in when logout fails', async () => {
    const store = createSessionStore();
    store.setSession({ accessToken: 'mine' });

    await expect(
      store.endSession(() => Promise.reject(new TypeError('fetch failed'))),
    ).rejects.toThrow('fetch failed');
    expect(store.getAccessToken()).toBe('mine');
  });
});

describe('removeLegacyTokens', () => {
  it('should delete every token an earlier build left in storage', () => {
    const storage = new MemoryStorage();
    storage.setItem('accessToken', 'old');
    storage.setItem('currentUser', '{}');
    storage.setItem('refreshToken', 'old');
    storage.setItem('theme', 'dark');

    removeLegacyTokens(() => storage);

    expect(storage.getItem('accessToken')).toBeNull();
    expect(storage.getItem('currentUser')).toBeNull();
    expect(storage.getItem('refreshToken')).toBeNull();
    expect(storage.getItem('theme')).toBe('dark');
  });

  it('should not throw when the browser blocks storage', () => {
    expect(() =>
      removeLegacyTokens(() => {
        throw new DOMException('blocked', 'SecurityError');
      }),
    ).not.toThrow();
  });
});
