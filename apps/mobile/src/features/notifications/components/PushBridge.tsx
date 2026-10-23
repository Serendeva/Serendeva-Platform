import { useEffect, type ReactElement } from 'react';
import {
  listenToPush,
  syncPushRegistration,
} from '../../../core/capabilities/notifications/push';
import {
  openRoute,
  routeForAction,
} from '../../../core/capabilities/notifications/handlers';
import { useAuth } from '../../auth';
import { hasLiveBanner } from '../hooks/useRealtimeSync';

/**
 * Renders nothing; while signed in it registers this phone for pushes if the person already
 * allowed them, and opens what a tapped push points at. It never asks for permission.
 */
export function PushBridge(): ReactElement | null {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (userId === undefined) return;
    void syncPushRegistration(userId);
  }, [userId]);

  useEffect(
    () =>
      listenToPush(target => {
        const route = routeForAction(target);
        if (route) openRoute(route);
      }, hasLiveBanner),
    [],
  );

  return null;
}
