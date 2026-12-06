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

  it('should end the session when the refresh is rejected', async () => {
    const store = createSessionStore();
    store.setSession({ accessToken: 'stale' });

    await expect(store.renew(() => Promise.reject(new Error('401')))).resolves.toBeNull();
    expect(store.getAccessToken()).toBeNull();
  });
});

describe('removeLegacyTokens', () => {
  it('should delete every token an earlier build left in storage', () => {
    const storage = new MemoryStorage();
    storage.setItem('accessToken', 'old');
    storage.setItem('currentUser', '{}');
    storage.setItem('refreshToken', 'old');
    storage.setItem('theme', 'dark');

    removeLegacyTokens(storage);

    expect(storage.getItem('accessToken')).toBeNull();
    expect(storage.getItem('currentUser')).toBeNull();
    expect(storage.getItem('refreshToken')).toBeNull();
    expect(storage.getItem('theme')).toBe('dark');
  });
});
