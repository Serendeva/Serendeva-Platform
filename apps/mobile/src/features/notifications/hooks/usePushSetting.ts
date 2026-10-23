import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Linking } from 'react-native';
import {
  getPushPermission,
  hasRegisteredPushToken,
  isPushOptedOut,
  registerPushToken,
  requestPushPermission,
  setPushOptedOut,
  unregisterPushToken,
} from '../../../core/capabilities/notifications/push';
import { useAuth } from '../../auth';

/** What the Profile's Notifications row shows. */
export type PushSetting =
  | { readonly status: 'loading' }
  /** Expo Go, or a build without a push project: nothing to switch. */
  | { readonly status: 'unavailable' }
  | { readonly status: 'on' }
  | { readonly status: 'off' }
  /** The person refused at the OS; only the phone's Settings can change that. */
  | { readonly status: 'blocked' };

const PUSH_SETTING_KEY = ['push', 'setting'] as const;

const TURN_ON_FAILED =
  'We couldn’t turn on notifications on this phone. Try again later.';

/**
 * The state of push notifications for this phone and account, and the one action that changes it:
 * allow (asking the OS the first time), switch off here, or open Settings when it is blocked.
 */
export function usePushSetting(): {
  readonly setting: PushSetting;
  readonly toggle: () => void;
  readonly isBusy: boolean;
  readonly error: string | null;
} {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: [...PUSH_SETTING_KEY, userId],
    queryFn: async (): Promise<PushSetting> => {
      const permission = await getPushPermission();
      if (permission === 'unavailable') return { status: 'unavailable' };
      if (permission === 'denied') return { status: 'blocked' };
      if (permission === 'undetermined') return { status: 'off' };
      const isOn =
        !(await isPushOptedOut(userId)) && (await hasRegisteredPushToken());
      return { status: isOn ? 'on' : 'off' };
    },
    enabled: userId !== '',
  });
  const setting: PushSetting = query.data ?? { status: 'loading' };

  const change = useMutation({
    mutationFn: async (): Promise<void> => {
      if (setting.status === 'on') {
        await setPushOptedOut(userId, true);
        await unregisterPushToken();
        return;
      }
      if (setting.status === 'blocked') {
        await Linking.openSettings();
        return;
      }
      const permission =
        (await getPushPermission()) === 'granted'
          ? 'granted'
          : await requestPushPermission();
      if (permission !== 'granted') return;
      await setPushOptedOut(userId, false);
      if ((await registerPushToken()) !== 'registered') {
        throw new Error(TURN_ON_FAILED);
      }
    },
    // Whatever happened, ask the phone again what is true now.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: [...PUSH_SETTING_KEY, userId],
      }),
  });

  return {
    setting,
    toggle: () => {
      if (
        change.isPending ||
        setting.status === 'loading' ||
        setting.status === 'unavailable'
      ) {
        return;
      }
      change.mutate();
    },
    isBusy: change.isPending,
    error: change.error ? change.error.message : null,
  };
}
