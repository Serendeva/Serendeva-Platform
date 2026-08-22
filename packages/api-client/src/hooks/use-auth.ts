'use client';

import { useMutation } from '@tanstack/react-query';
import type {
  AuthResponse,
  LoginInput,
  RefreshInput,
  RegisterInput,
  ResetPasswordInput,
  ResetPasswordRequestInput,
  VerifyEmailInput,
} from '@serendeva/types';
import type { ApiClient } from '../client.js';

export function useLogin(api: ApiClient) {
  return useMutation<AuthResponse, Error, LoginInput>({
    mutationFn: (input) => api.auth.login(input),
  });
}

export function useRegister(api: ApiClient) {
  return useMutation<AuthResponse, Error, RegisterInput>({
    mutationFn: (input) => api.auth.register(input),
  });
}

export function useRefreshSession(api: ApiClient) {
  return useMutation<
    { accessToken: string; refreshToken: string },
    Error,
    RefreshInput | undefined
  >({
    mutationFn: (input) => api.auth.refresh(input),
  });
}

export function useLogout(api: ApiClient) {
  return useMutation<{ success: true }, Error, RefreshInput | undefined>({
    mutationFn: (input) => api.auth.logout(input),
  });
}

export function useVerifyEmail(api: ApiClient) {
  return useMutation<{ success: true }, Error, VerifyEmailInput>({
    mutationFn: (input) => api.auth.verifyEmail(input),
  });
}

export function useForgotPassword(api: ApiClient) {
  return useMutation<{ success: true }, Error, ResetPasswordRequestInput>({
    mutationFn: (input) => api.auth.forgotPassword(input),
  });
}

export function useResetPassword(api: ApiClient) {
  return useMutation<{ success: true }, Error, ResetPasswordInput>({
    mutationFn: (input) => api.auth.resetPassword(input),
  });
}
