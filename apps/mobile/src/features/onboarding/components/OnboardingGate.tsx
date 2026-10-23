import { useEffect, useRef, type ReactElement } from 'react';
import { navigationRef } from '../../../core/navigation/navigationRef';
import { useAuthStore } from '../../auth';
import { useAvatar } from '../../body-scan';
import { useWardrobeStats } from '../../wardrobe';
import {
  loadOnboardingSeen,
  markOnboardingSeen,
  useOnboardingStore,
} from '../store/onboarding.store';

/** True when the app is resting on its tabs: nothing else (a tapped push, a link) has been opened over them. */
function isOnMain(): boolean {
  if (!navigationRef.isReady()) return false;
  const state = navigationRef.getRootState();
  return state.routes.length === 1 && state.routes[0]?.name === 'Main';
}

/**
 * Renders nothing; once per account on this phone it decides whether the first-run flow is for this
 * person, and opens it. It is never in the way: until both answers are in (and if either fails) it
 * does nothing at all.
 */
export function OnboardingGate(): ReactElement | null {
  const userId = useAuthStore(s => s.user?.id);
  const hasSeen = useOnboardingStore(s =>
    userId === undefined ? undefined : s.seen[userId],
  );

  useEffect(() => {
    if (userId !== undefined && hasSeen === undefined) {
      void loadOnboardingSeen(userId);
    }
  }, [userId, hasSeen]);

  if (userId === undefined || hasSeen !== false) return null;
  return <FirstRunCheck key={userId} userId={userId} />;
}

interface FirstRunCheckProps {
  readonly userId: string;
}

/** The one-off look at what this account has: a person with nothing yet is welcomed. */
function FirstRunCheck({ userId }: FirstRunCheckProps): ReactElement | null {
  const stats = useWardrobeStats();
  const avatar = useAvatar();
  const hasDecided = useRef(false);

  // A stored answer may be out of date, so wait for a fresh one; a failed read decides nothing.
  const isSettled =
    stats.isSuccess &&
    !stats.isFetching &&
    avatar.isSuccess &&
    !avatar.isFetching;
  const hasNothing =
    isSettled && stats.data.totalCount === 0 && avatar.data === null;

  useEffect(() => {
    if (!isSettled || hasDecided.current) return;
    hasDecided.current = true;
    if (!hasNothing) {
      // Someone who already has things is not a first-timer, now or after clearing them out.
      void markOnboardingSeen(userId);
      return;
    }
    // If something else is already open (a tapped push, a link), it wins; asked again next launch.
    if (isOnMain()) navigationRef.navigate('Onboarding');
  }, [isSettled, hasNothing, userId]);

  return null;
}
