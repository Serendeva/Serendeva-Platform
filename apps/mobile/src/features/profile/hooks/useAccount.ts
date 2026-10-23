import { queryKeys } from '@serendeva/api-client';
import type { UserProfileResponse } from '@serendeva/types';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { profileApi } from '../api/profile.api';

/**
 * The whole account (`GET /users/me`): name, skin tone, whether it has a password, consent. It is
 * cached under the shared "me" key, so body-scan reads the same entry for the consent flag.
 */
export function useAccount(): UseQueryResult<UserProfileResponse> {
  return useQuery({
    queryKey: queryKeys.auth.me(),
    queryFn: ({ signal }) => profileApi.get(signal),
  });
}
