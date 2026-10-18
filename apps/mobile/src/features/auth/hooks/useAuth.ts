import { useMutation } from '@tanstack/react-query';
import { describeApiError } from '../../../core/api/errors';
import { authApi } from '../api/auth.api';
import {
  endSession,
  establishSession,
  useAuthStore,
} from '../store/auth.store';

/** Wording for the auth error codes in API_DESIGN.md §12b. */
const AUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AUTH_INVALID_CREDENTIALS: 'Incorrect email or password.',
  USER_EMAIL_EXISTS:
    'An account with this email already exists. Try signing in instead.',
};

export function describeAuthError(err: unknown): string {
  return describeApiError(err, AUTH_ERROR_MESSAGES);
}

/** The signed-in user and where the app is in its session lifecycle. */
export function useAuth() {
  const status = useAuthStore(s => s.status);
  const user = useAuthStore(s => s.user);
  return { status, user, isAuthenticated: status === 'authenticated' };
}

export function useLogin() {
  return useMutation({
    mutationFn: authApi.login,
    // The navigator swaps to the main app as soon as the session is established.
    onSuccess: establishSession,
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: authApi.register,
    onSuccess: establishSession,
  });
}

export function useLogout() {
  return useMutation({ mutationFn: endSession });
}

export function useResendVerification() {
  return useMutation({ mutationFn: authApi.resendVerification });
}
