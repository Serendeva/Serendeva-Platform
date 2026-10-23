import { create } from 'zustand';
import { secureStorage } from '../../../core/infrastructure/storage/secureStorage';

const KEY_PREFIX = 'serendeva.onboarding.';
const SEEN = '1';

/**
 * Where "this phone has shown the first-run flow to this account" is kept. One key per account, so
 * a second person signing in on the same phone is welcomed too, and the first is not shown it twice.
 * Like the appearance choice it stays on the phone across sign-outs. (Keys allow only letters,
 * digits, ".", "-" and "_".)
 */
export function onboardingKey(userId: string): string {
  return `${KEY_PREFIX}${userId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

interface OnboardingState {
  /** By account id: true once shown, false once known not to have been; missing while not yet read. */
  readonly seen: Readonly<Record<string, boolean>>;
}

export const useOnboardingStore = create<OnboardingState>(() => ({ seen: {} }));

function setSeen(userId: string, isSeen: boolean): void {
  useOnboardingStore.setState(state => ({
    seen: { ...state.seen, [userId]: isSeen },
  }));
}

/** Reads the stored flag for this account into the store. */
export async function loadOnboardingSeen(userId: string): Promise<void> {
  const stored = await secureStorage.get(onboardingKey(userId));
  setSeen(userId, stored === SEEN);
}

/**
 * Records that the flow is over for this account, at once in memory and then on the phone. If the
 * write fails the person is simply welcomed once more next time; nothing else depends on it.
 */
export async function markOnboardingSeen(userId: string): Promise<void> {
  setSeen(userId, true);
  try {
    await secureStorage.set(onboardingKey(userId), SEEN);
  } catch {
    // Not worth interrupting anyone for.
  }
}

/** Test seam: forget what was read so each test starts from a cold app. */
export function resetOnboardingForTests(): void {
  useOnboardingStore.setState({ seen: {} });
}
