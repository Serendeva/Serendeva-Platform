import { queryKeys } from '@serendeva/api-client';
import { useRef } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { newIdempotencyKey } from '../../../../core/api/idempotency';
import { discardLocalFile } from '../../../../core/capabilities/images/photoCapture';
import { pollInterval } from '../../../../core/infrastructure/realtime/realtimeClient';
import { AvatarRepositoryImpl } from '../../data/repositories/AvatarRepositoryImpl';
import {
  isGenerating,
  isViewable,
  type Avatar,
  type BodyPhotos,
} from '../../domain/entities/Avatar';
import { summarize, type BodyMetrics } from '../../domain/entities/BodyMetrics';
import { CreateAvatarUseCase } from '../../domain/usecases/CreateAvatarUseCase';
import { GetAvatarModelUseCase } from '../../domain/usecases/GetAvatarModelUseCase';

import { CreateAvatarFromMeasurementsUseCase } from '../../domain/usecases/CreateAvatarFromMeasurementsUseCase';
import { DeleteAvatarUseCase } from '../../domain/usecases/DeleteAvatarUseCase';
import { GetAvatarUseCase } from '../../domain/usecases/GetAvatarUseCase';

// Manual wiring, no DI container (MOBILE_ARCHITECTURE.md §5).
const repository = new AvatarRepositoryImpl();
const createAvatar = new CreateAvatarUseCase(repository, discardLocalFile);
const getAvatarModel = new GetAvatarModelUseCase(repository);

const getAvatar = new GetAvatarUseCase(repository);

const deleteAvatar = new DeleteAvatarUseCase(repository);

const createFromMeasurements = new CreateAvatarFromMeasurementsUseCase(
  repository,
);

const avatarKey = queryKeys.avatar.me();

/** Generation runs on the AI worker and usually takes a minute or two; check this often meanwhile. */
export const AVATAR_POLL_MS = 5_000;

/** The user's avatar (null if none), re-checked while it is being generated. */
export function useAvatar(): UseQueryResult<Avatar | null> {
  return useQuery({
    queryKey: avatarKey,
    queryFn: ({ signal }) => getAvatar.execute(signal),
    refetchInterval: query => {
      const avatar = query.state.data;
      return avatar && isGenerating(avatar)
        ? pollInterval(AVATAR_POLL_MS)
        : false;
    },
  });
}

export function useCreateAvatar(): UseMutationResult<
  Avatar,
  Error,
  BodyPhotos
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (photos: BodyPhotos) => createAvatar.execute(photos),
    // A 403 CONSENT_REQUIRED sends the person to the consent screen (core/.../queryClient.ts).
    meta: { consentResume: 'BodyScanCamera' },
    // The API answers with the avatar already GENERATING; show that straight away (polling starts).
    onSuccess: avatar => queryClient.setQueryData(avatarKey, avatar),
  });
}

/**
 * Makes the avatar from the given (saved) measurements. One key per attempt: if the answer is lost
 * and the person tries again, the API returns the first result instead of starting a second
 * generation. The request has no body, so the key is all that says which numbers it is for:
 * it is renewed when they change, and after an attempt that worked.
 */
export function useCreateAvatarFromMeasurements(): UseMutationResult<
  Avatar,
  Error,
  BodyMetrics
> {
  const queryClient = useQueryClient();
  const attempt = useRef<{ measurements: string; key: string } | null>(null);
  return useMutation({
    mutationFn: (metrics: BodyMetrics) => {
      const measurements = summarize(metrics);
      if (attempt.current?.measurements !== measurements) {
        attempt.current = { measurements, key: newIdempotencyKey() };
      }
      return createFromMeasurements.execute(attempt.current.key);
    },
    // A 403 CONSENT_REQUIRED sends the person to the consent screen, then back here.
    meta: { consentResume: 'AvatarMeasurements' },
    onSuccess: avatar => {
      attempt.current = null;
      queryClient.setQueryData(avatarKey, avatar);
    },
  });
}

export function useDeleteAvatar(): UseMutationResult<void, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteAvatar.execute(),
    onSuccess: () => {
      queryClient.setQueryData(avatarKey, null);
      queryClient.removeQueries({ queryKey: [...avatarKey, 'model'] });
    },
  });
}

/** Local file of the avatar's 3D model. One download per generated model, kept across signed-URL changes. */
export function useAvatarModel(avatar: Avatar): UseQueryResult<string> {
  return useQuery({
    queryKey: [...avatarKey, 'model', avatar.id, String(avatar.processedAt)],
    queryFn: () => getAvatarModel.execute(avatar),
    enabled: isViewable(avatar),
    staleTime: Infinity,
  });
}
