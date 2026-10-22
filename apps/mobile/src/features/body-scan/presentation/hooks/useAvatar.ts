import { queryKeys } from '@serendeva/api-client';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { discardLocalFile } from '../../../../core/capabilities/images/photoCapture';
import { pollInterval } from '../../../../core/infrastructure/realtime/realtimeClient';
import { AvatarRepositoryImpl } from '../../data/repositories/AvatarRepositoryImpl';
import {
  isGenerating,
  isViewable,
  type Avatar,
  type BodyPhotos,
} from '../../domain/entities/Avatar';
import { CreateAvatarUseCase } from '../../domain/usecases/CreateAvatarUseCase';
import { GetAvatarModelUseCase } from '../../domain/usecases/GetAvatarModelUseCase';

// Manual wiring, no DI container (MOBILE_ARCHITECTURE.md §5).
const repository = new AvatarRepositoryImpl();
const createAvatar = new CreateAvatarUseCase(repository, discardLocalFile);
const getAvatarModel = new GetAvatarModelUseCase(repository);

const avatarKey = queryKeys.avatar.me();

/** Generation runs on the AI worker and usually takes a minute or two; check this often meanwhile. */
export const AVATAR_POLL_MS = 5_000;

/** The user's avatar (null if none), re-checked while it is being generated. */
export function useAvatar(): UseQueryResult<Avatar | null> {
  return useQuery({
    queryKey: avatarKey,
    queryFn: ({ signal }) => repository.get(signal),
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

export function useDeleteAvatar(): UseMutationResult<void, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => repository.remove(),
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
