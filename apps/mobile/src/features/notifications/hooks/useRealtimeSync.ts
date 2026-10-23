import { queryKeys } from '@serendeva/api-client';
import { JOB_TYPES, WS_EVENTS } from '@serendeva/types';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { notify } from '../../../core/capabilities/notifications/inAppNotifications';
import type {
  JobCompletedEvent,
  JobFailedEvent,
} from '../../../core/infrastructure/realtime/events';
import { realtime } from '../../../core/infrastructure/realtime/realtimeClient';

/** What each finished or failed job means to the person, and where tapping it goes. */
const JOB_MESSAGES: Readonly<
  Record<
    string,
    {
      readonly action: string;
      readonly completed: { readonly title: string; readonly body: string };
      readonly failed: { readonly title: string; readonly body: string };
    }
  >
> = {
  [JOB_TYPES.GARMENT_PROCESS]: {
    action: 'garment',
    completed: {
      title: 'Your item is ready',
      body: 'We’ve finished analysing your photo. Tap to see it.',
    },
    failed: {
      title: 'We couldn’t process a photo',
      body: 'Tap to see the item and try again.',
    },
  },
  [JOB_TYPES.AVATAR_RENDER_TRY_ON]: {
    // Its entity is an outfit, which the app has no screen for: the banner opens nothing.
    action: 'outfit',
    completed: {
      title: 'Your outfit is on',
      body: 'See it on your avatar in the Avatar tab.',
    },
    failed: {
      title: 'We couldn’t try that outfit on',
      body: 'Open the Avatar tab to try again.',
    },
  },
  [JOB_TYPES.AVATAR_GENERATE]: {
    action: 'avatar',
    completed: { title: 'Your avatar is ready', body: 'Tap to see it in 3D.' },
    failed: {
      title: 'We couldn’t make your avatar',
      body: 'Tap to try again with new photos.',
    },
  },
};

/** The notification targets (`action.type`) a live event already shows a banner for. */
const BANNER_TARGET_TYPES: ReadonlySet<string> = new Set(
  Object.values(JOB_MESSAGES).map(messages => messages.action),
);

/** Whether a push for this target repeats a banner the live connection shows. */
export function hasLiveBanner(target: { readonly type: string }): boolean {
  return BANNER_TARGET_TYPES.has(target.type);
}

/**
 * Turns live events into what the person sees: the affected screens refresh (wardrobe,
 * avatar), and a banner says what happened. Mounted once while signed in.
 */
export function useRealtimeSync(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const refreshFor = (jobType: string) => {
      if (jobType.startsWith('garment:')) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.wardrobe.all(),
        });
      } else if (jobType === JOB_TYPES.AVATAR_GENERATE) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.avatar.me() });
      } else if (jobType === JOB_TYPES.AVATAR_RENDER_TRY_ON) {
        // A render being followed looks again now, instead of at its next poll.
        void queryClient.invalidateQueries({ queryKey: queryKeys.tryOn.all() });
      } else if (jobType === JOB_TYPES.OUTFIT_RECOMMEND) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.outfits.all(),
        });
      }
    };

    const onJobEnded = (
      event: JobCompletedEvent | JobFailedEvent,
      outcome: 'completed' | 'failed',
    ) => {
      refreshFor(event.type);
      const messages = JOB_MESSAGES[event.type];
      if (!messages) return;
      notify({
        id: `${event.jobId}:${outcome}`,
        ...messages[outcome],
        action: { type: messages.action, targetId: event.entityId },
        tone: outcome === 'failed' ? 'error' : 'info',
      });
    };

    const unsubscribers = [
      realtime.on(WS_EVENTS.JOB_COMPLETED, event =>
        onJobEnded(event, 'completed'),
      ),
      realtime.on(WS_EVENTS.JOB_FAILED, event => onJobEnded(event, 'failed')),
      // The suggestions are ready: the Outfits tab shows them without being asked again.
      realtime.on(WS_EVENTS.OUTFIT_SUGGESTED, () => {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.outfits.all(),
        });
      }),
      realtime.on(WS_EVENTS.NOTIFICATION, event =>
        notify({ ...event, tone: 'info' }),
      ),
      // Events missed while disconnected are gone: after every (re)connect, re-read what
      // is on screen rather than trusting it (CONTRACTS_AND_EVENTS.md §5 reconnect rule).
      realtime.onStatus(connected => {
        if (!connected) return;
        void queryClient.invalidateQueries({
          queryKey: queryKeys.wardrobe.all(),
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.avatar.me() });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.outfits.all(),
        });
      }),
    ];
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [queryClient]);
}
