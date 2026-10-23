import type { UpdateProfileInput, UserProfileResponse } from '@serendeva/types';
import { api } from '../../../core/api/client';

/** The signed-in person's own profile (`/users/me`). */
export const profileApi = {
  get: (signal?: AbortSignal): Promise<UserProfileResponse> =>
    api.get<UserProfileResponse>('/users/me', { signal }),

  /** Partial: only what is sent changes. A `skinTone` of null clears it. */
  update: (input: UpdateProfileInput): Promise<UserProfileResponse> =>
    api.patch<UserProfileResponse>('/users/me', input),
};
