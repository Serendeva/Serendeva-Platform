'use client';

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  CatalogItemResponse,
  CreateCatalogItemInput,
  UserProfileResponse,
  VendorAnalyticsResponse,
  VendorApiKeyCreated,
  VendorResponse,
} from '@serendeva/types';
import { ApiClientError, type ApiClient, type PagedResult } from '../client.js';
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

/** One month (`YYYY-MM`) of the vendor's k = 20 aggregates (BL-143). */
export function useVendorAnalytics(
  api: ApiClient,
  period: string,
): UseQueryResult<VendorAnalyticsResponse> {
  return useQuery<VendorAnalyticsResponse>({
    queryKey: queryKeys.vendor.analytics(period),
    queryFn: () => api.vendors.analytics({ period }),
  });
}

/** One page of the vendor's own catalog (BL-142). The previous page stays on screen while the next loads. */
export function useVendorCatalog(
  api: ApiClient,
  query: { readonly page: number; readonly pageSize: number },
): UseQueryResult<PagedResult<CatalogItemResponse>> {
  return useQuery<PagedResult<CatalogItemResponse>>({
    queryKey: queryKeys.vendor.catalog.list(query),
    queryFn: () => api.vendors.listCatalog(query),
    placeholderData: keepPreviousData,
  });
}

export function useVendorCatalogItem(
  api: ApiClient,
  id: string,
): UseQueryResult<CatalogItemResponse> {
  return useQuery<CatalogItemResponse>({
    queryKey: queryKeys.vendor.catalog.item(id),
    queryFn: () => api.vendors.getCatalogItem(id),
  });
}

export interface CatalogItemWrite {
  readonly input: CreateCatalogItemInput;
  /** Required to add an item; when replacing, leave it out to keep the stored photo. */
  readonly image?: Blob;
}

type CatalogItemCreate = CatalogItemWrite & { readonly image: Blob };

export function useCreateCatalogItem(
  api: ApiClient,
): UseMutationResult<CatalogItemResponse, Error, CatalogItemCreate> {
  const queryClient = useQueryClient();
  return useMutation<CatalogItemResponse, Error, CatalogItemCreate>({
    mutationFn: ({ input, image }) => api.vendors.createCatalogItem(input, image),
    onSuccess: (item) => {
      queryClient.setQueryData(queryKeys.vendor.catalog.item(item.id), item);
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendor.catalog.lists() });
    },
  });
}

/** `PUT`: every field is replaced, so send the whole item, not only what changed. */
export function useReplaceCatalogItem(
  api: ApiClient,
  id: string,
): UseMutationResult<CatalogItemResponse, Error, CatalogItemWrite> {
  const queryClient = useQueryClient();
  return useMutation<CatalogItemResponse, Error, CatalogItemWrite>({
    mutationFn: ({ input, image }) => api.vendors.replaceCatalogItem(id, input, image),
    // The answer is the saved item, so only the lists are read again.
    onSuccess: (item) => {
      queryClient.setQueryData(queryKeys.vendor.catalog.item(id), item);
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendor.catalog.lists() });
    },
  });
}

/**
 * Deleting is permanent; the item leaves every list. Its cached copy is dropped only when no
 * screen shows it: removing it under the open item page would make that page read it again
 * and show a 404 while it leaves. Unwatched, it goes when the cache collects it.
 */
export function useDeleteCatalogItem(api: ApiClient): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => api.vendors.deleteCatalogItem(id),
    onSuccess: (_answer, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.vendor.catalog.item(id), type: 'inactive' });
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendor.catalog.lists() });
    },
    // Deleted elsewhere already: the lists still show it, so read them again.
    onError: (error) => {
      if (error instanceof ApiClientError && error.code === 'CATALOG_ITEM_NOT_FOUND') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.vendor.catalog.lists() });
      }
    },
  });
}
