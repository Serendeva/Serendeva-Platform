import { queryKeys } from '@serendeva/api-client';
import { JOB_NOTIFICATION_COPY, JOB_TYPES, WS_EVENTS } from '@serendeva/types';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { notify } from '../../../core/capabilities/notifications/inAppNotifications';
import type {
  JobCompletedEvent,
  JobFailedEvent,
} from '../../../core/infrastructure/realtime/events';
import { realtime } from '../../../core/infrastructure/realtime/realtimeClient';

/**
 * The notification targets (`action.type`) a live event already shows a banner for. The words come
 * from the table the API's push also uses (`JOB_NOTIFICATION_COPY`), so the banner, the push and
 * this check cannot drift apart.
 */
const BANNER_TARGET_TYPES: ReadonlySet<string> = new Set(
  Object.values(JOB_NOTIFICATION_COPY).map(copy => copy.entity),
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
      // Whatever job ended, the Activity screen and the Profile count read it again.
      void queryClient.invalidateQueries({ queryKey: queryKeys.jobs.all() });
      const copy = JOB_NOTIFICATION_COPY[event.type];
      if (!copy) return;
      notify({
        id: `${event.jobId}:${outcome}`,
        ...copy[outcome],
        action: { type: copy.entity, targetId: event.entityId },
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
        void queryClient.invalidateQueries({ queryKey: queryKeys.jobs.all() });
      }),
    ];
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [queryClient]);
}
