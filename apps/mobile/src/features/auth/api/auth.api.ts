import type {
  AuthResponse,
  DeleteAccountResponse,
  LoginInput,
  RegisterInput,
} from '@serendeva/types';
import { api } from '../../../core/api/client';

export interface TokenPair {
  readonly accessToken: string;
  readonly refreshToken: string;
}

/**
 * Auth endpoints (API_DESIGN.md §2). All but `resendVerification` are called without a bearer
 * token; mobile passes the refresh token in the request body (web uses a cookie instead).
 */
export const authApi = {
  login: (input: LoginInput): Promise<AuthResponse> =>
    api.post<AuthResponse>('/auth/login', input, { auth: false }),

  register: (input: RegisterInput): Promise<AuthResponse> =>
    api.post<AuthResponse>('/auth/register', input, { auth: false }),

  refresh: (refreshToken: string): Promise<TokenPair> =>
    api.post<TokenPair>('/auth/refresh', { refreshToken }, { auth: false }),

  logout: (refreshToken: string): Promise<void> =>
    api.post<void>('/auth/logout', { refreshToken }, { auth: false }),

  resendVerification: (): Promise<void> =>
    api.post<void>('/auth/resend-verification'),

  /** Closes the account after 30 days; the password proves it is the account holder asking. */
  deleteAccount: (password: string): Promise<DeleteAccountResponse> =>
    api.delete<DeleteAccountResponse>('/users/me', { body: { password } }),
};
