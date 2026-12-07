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

/** A refresh the test settles by hand, to put sign-in and sign-out in the middle of it. */
function deferredRefresh(): {
  refresh: () => Promise<{ accessToken: string }>;
  succeed: (token: string) => void;
  fail: () => void;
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
    fail: () => reject(new Error('401')),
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
      throw new Error('offline');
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

  it('should end the session and say so when the refresh is rejected', async () => {
    const onSessionEnded = vi.fn();
    const store = createSessionStore({ onSessionEnded });
    store.setSession({ accessToken: 'stale' });

    await expect(store.renew(() => Promise.reject(new Error('401')))).resolves.toBeNull();
    expect(store.getAccessToken()).toBeNull();
    expect(onSessionEnded).toHaveBeenCalledOnce();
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

  it('should let sign-out wait for a renewal in flight', async () => {
    const store = createSessionStore();
    const refresh = deferredRefresh();
    void store.renew(refresh.refresh);
    let isSettled = false;
    const settled = store.settled().then(() => {
      isSettled = true;
    });

    await Promise.resolve();
    expect(isSettled).toBe(false);
    refresh.succeed('renewed');
    await settled;
    expect(isSettled).toBe(true);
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
