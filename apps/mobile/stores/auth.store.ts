import { create } from 'zustand';

interface AuthState {
  readonly accessToken: string | null;
  setAccessToken: (token: string | null) => void;
  clear: () => void;
}

/** Client-side auth state. Token persistence (MMKV) wired per-feature (Phase 1). */
export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  setAccessToken: (accessToken) => set({ accessToken }),
  clear: () => set({ accessToken: null }),
}));
