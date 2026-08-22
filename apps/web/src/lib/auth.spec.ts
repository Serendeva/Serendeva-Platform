import { describe, expect, it } from 'vitest';
import type { AuthResponse } from '@serendeva/types';
import * as auth from './auth';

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

const session: AuthResponse = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  user: {
    id: 'user-1',
    email: 'user@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: 'CONSUMER',
    isVerified: false,
  },
};

describe('persistSession', () => {
  it('keeps the browser session without exposing the refresh token to JavaScript storage', () => {
    expect(auth.persistSession).toBeTypeOf('function');
    const storage = new MemoryStorage();
    storage.setItem('refreshToken', 'legacy-refresh-token');

    auth.persistSession(session, storage);

    expect(storage.getItem('accessToken')).toBe('access-token');
    expect(storage.getItem('currentUser')).toBe(JSON.stringify(session.user));
    expect(storage.getItem('refreshToken')).toBeNull();
  });
});
