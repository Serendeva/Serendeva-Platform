import { queryKeys } from '@serendeva/api-client';
import type { UpdateProfileInput, UserProfileResponse } from '@serendeva/types';
import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { updateStoredUser } from '../../auth';
import { profileApi } from '../api/profile.api';

/** Saves a profile edit, then makes the app show it: the cached account and the name in the session. */
export function useUpdateProfile(): UseMutationResult<
  UserProfileResponse,
  Error,
  UpdateProfileInput
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: profileApi.update,
    onSuccess: async profile => {
      queryClient.setQueryData(queryKeys.auth.me(), profile);
      await updateStoredUser({
        id: profile.id,
        email: profile.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
        role: profile.role,
        isVerified: profile.isVerified,
      });
    },
  });
}
