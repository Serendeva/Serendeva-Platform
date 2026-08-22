'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AvatarResponse,
  CreateGarmentInput,
  GarmentResponse,
  ListGarmentsQuery,
  UpdateGarmentInput,
  WardrobeStatsResponse,
} from '@serendeva/types';
import type { ApiClient } from '../client.js';
import { queryKeys } from '../keys.js';

export function useGarments(api: ApiClient, query?: Partial<ListGarmentsQuery>) {
  return useQuery<readonly GarmentResponse[]>({
    queryKey: queryKeys.wardrobe.list(query ?? {}),
    queryFn: () => api.wardrobe.listGarments(query),
  });
}

export function useWardrobeStats(api: ApiClient) {
  return useQuery<WardrobeStatsResponse>({
    queryKey: queryKeys.wardrobe.stats(),
    queryFn: () => api.wardrobe.stats(),
  });
}

export function useCreateGarment(api: ApiClient) {
  const queryClient = useQueryClient();
  return useMutation<
    GarmentResponse,
    Error,
    { readonly input: CreateGarmentInput; readonly image: Blob }
  >({
    mutationFn: ({ input, image }) => api.wardrobe.createGarment(input, image),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.wardrobe.all() });
    },
  });
}

export function useUpdateGarment(api: ApiClient) {
  const queryClient = useQueryClient();
  return useMutation<
    GarmentResponse,
    Error,
    { readonly id: string; readonly input: UpdateGarmentInput }
  >({
    mutationFn: ({ id, input }) => api.wardrobe.updateGarment(id, input),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.wardrobe.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.wardrobe.detail(variables.id) }),
      ]);
    },
  });
}

export function useDeleteGarment(api: ApiClient) {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => api.wardrobe.deleteGarment(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.wardrobe.all() });
    },
  });
}

export function useAvatar(api: ApiClient) {
  return useQuery<AvatarResponse>({
    queryKey: queryKeys.avatar.me(),
    queryFn: () => api.avatar.get(),
    retry: false,
  });
}

export function useCreateAvatar(api: ApiClient) {
  const queryClient = useQueryClient();
  return useMutation<
    AvatarResponse,
    Error,
    { readonly frontPhoto?: Blob; readonly sidePhoto?: Blob } | undefined
  >({
    mutationFn: (photos) => api.avatar.create(photos),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.avatar.me() });
    },
  });
}
