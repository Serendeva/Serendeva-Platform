'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UserProfileResponse, VendorApiKeyCreated, VendorResponse } from '@serendeva/types';
import type { ApiClient } from '../client.js';
import { queryKeys } from '../keys.js';

/** The signed-in account (`GET /users/me`); the vendor portal reads the role from it. */
export function useOwnAccount(api: ApiClient) {
  return useQuery<UserProfileResponse>({
    queryKey: queryKeys.auth.me(),
    queryFn: () => api.users.me(),
  });
}

/** The caller's vendor profile, with `apiKeyCreatedAt` (null when there is no key). */
export function useVendorMe(api: ApiClient) {
  return useQuery<VendorResponse>({
    queryKey: queryKeys.vendor.me(),
    queryFn: () => api.vendors.me(),
  });
}

/**
 * Mints the vendor's API key; the previous one stops working at once. The plaintext key is shown
 * once, so the mutation keeps no copy once nothing observes it (`gcTime: 0`): call `reset()` when the
 * key leaves the screen. Never put the answer in the query cache.
 */
export function useCreateApiKey(api: ApiClient) {
  const queryClient = useQueryClient();
  return useMutation<VendorApiKeyCreated, Error, void>({
    mutationFn: () => api.vendors.createApiKey(),
    gcTime: 0,
    // Not awaited: the key must reach the screen at once, not after the profile is read again.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendor.me() });
    },
  });
}

/** Revokes the vendor's API key: it stops working at once. Idempotent. */
export function useRevokeApiKey(api: ApiClient) {
  const queryClient = useQueryClient();
  return useMutation<void, Error, void>({
    mutationFn: () => api.vendors.revokeApiKey(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendor.me() });
    },
  });
}
