import type {
  AuthResponse,
  ChangePasswordInput,
  DeleteAccountResponse,
  LoginInput,
  PublicUser,
  RegisterInput,
  ResetPasswordInput,
  ResetPasswordRequestInput,
  VerifyEmailInput,
} from '@serendeva/types';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { describeApiError } from '../../../core/api/errors';
import { authApi } from '../api/auth.api';
import {
  completeAccountDeletion,
  completePasswordChange,
  endSession,
  establishSession,
  useAuthStore,
  type AuthStatus,
} from '../store/auth.store';

/** Wording for the auth error codes in API_DESIGN.md §12b. */
const AUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AUTH_INVALID_CREDENTIALS: 'Incorrect email or password.',
  ACCOUNT_SUSPENDED: 'This account is suspended, so it can’t sign in.',
  REAUTH_FAILED: 'That password isn’t right.',
  REAUTH_RATE_LIMITED: 'Too many tries. Wait a moment and try again.',
  AUTH_RESET_TOKEN_INVALID:
    'This link has expired or was already used. Ask for a new one.',
  AUTH_VERIFICATION_TOKEN_INVALID:
    'This link has expired or was already used. Ask for a new one from your profile.',
  USER_EMAIL_EXISTS:
    'An account with this email already exists. Try signing in instead.',
  PASSWORD_TOO_COMMON:
    'That password is too easy to guess. Choose a different one.',
};

export function describeAuthError(err: unknown): string {
  return describeApiError(err, AUTH_ERROR_MESSAGES);
}

/**
 * Wording for changing the password. A wrong current password is a 403, not a session ending:
 * the person is still signed in and only has to type it again.
 */
const CHANGE_PASSWORD_MESSAGES: Readonly<Record<string, string>> = {
  ...AUTH_ERROR_MESSAGES,
  REAUTH_FAILED: 'That isn’t your current password.',
  PASSWORD_UNCHANGED: 'Choose a password different from your current one.',
  // The hourly limit on this route (a few wrong guesses is REAUTH_RATE_LIMITED, above).
  RATE_LIMITED:
    'You’ve tried too many times. Please wait an hour, then try again.',
};

export function describeChangePasswordError(err: unknown): string {
  return describeApiError(err, CHANGE_PASSWORD_MESSAGES);
}

/** The signed-in user and where the app is in its session lifecycle. */
export function useAuth(): {
  readonly status: AuthStatus;
  readonly user: PublicUser | null;
  readonly isAuthenticated: boolean;
} {
  const status = useAuthStore(s => s.status);
  const user = useAuthStore(s => s.user);
  return { status, user, isAuthenticated: status === 'authenticated' };
}

export function useLogin(): UseMutationResult<AuthResponse, Error, LoginInput> {
  return useMutation({
    mutationFn: authApi.login,
    // The navigator swaps to the main app as soon as the session is established.
    onSuccess: establishSession,
  });
}

export function useRegister(): UseMutationResult<
  AuthResponse,
  Error,
  RegisterInput
> {
  return useMutation({
    mutationFn: authApi.register,
    onSuccess: establishSession,
  });
}

export function useLogout(): UseMutationResult<void, Error, void> {
  return useMutation({ mutationFn: endSession });
}

/** Changes the password and takes the new session the API hands back. */
export function useChangePassword(): UseMutationResult<
  AuthResponse,
  Error,
  ChangePasswordInput
> {
  return useMutation({
    mutationFn: authApi.changePassword,
    onSuccess: completePasswordChange,
  });
}

export function useForgotPassword(): UseMutationResult<
  void,
  Error,
  ResetPasswordRequestInput
> {
  return useMutation({ mutationFn: authApi.forgotPassword });
}

export function useResetPassword(): UseMutationResult<
  void,
  Error,
  ResetPasswordInput
> {
  return useMutation({ mutationFn: authApi.resetPassword });
}

export function useVerifyEmail(): UseMutationResult<
  void,
  Error,
  VerifyEmailInput
> {
  return useMutation({ mutationFn: authApi.verifyEmail });
}

export function useResendVerification(): UseMutationResult<void, Error, void> {
  return useMutation({ mutationFn: authApi.resendVerification });
}

/** Closes the account and signs out; the sign-in screen then explains the 30 days. */
export function useDeleteAccount(): UseMutationResult<
  DeleteAccountResponse,
  Error,
  string
> {
  return useMutation({
    mutationFn: authApi.deleteAccount,
    onSuccess: completeAccountDeletion,
  });
}

/** When the closed account will be erased, if the person has just closed it; else null. */
export function useAccountDeletionNotice(): string | null {
  return useAuthStore(s => s.deletion?.purgeAt ?? null);
}
