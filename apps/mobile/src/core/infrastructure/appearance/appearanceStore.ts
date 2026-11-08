import { create } from 'zustand';
import type { AppearancePreference } from '../../../design-system';
import { secureStorage } from '../storage/secureStorage';

const APPEARANCE_KEY = 'serendeva.appearance';

interface AppearanceState {
  readonly preference: AppearancePreference;
  /** False until the stored choice has been read, so the app does not flash the wrong theme. */
  readonly isLoaded: boolean;
}

const INITIAL: AppearanceState = { preference: 'system', isLoaded: false };

export const useAppearanceStore = create<AppearanceState>(() => INITIAL);

function isPreference(value: string | null): value is AppearancePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** Reads the person's choice (light, dark or follow the phone); with none stored, follows the phone. */
export async function loadAppearance(): Promise<void> {
  const stored = await secureStorage.get(APPEARANCE_KEY);
  useAppearanceStore.setState({
    preference: isPreference(stored) ? stored : 'system',
    isLoaded: true,
  });
}

/** Applies a choice at once and remembers it. */
export async function setAppearance(
  preference: AppearancePreference,
): Promise<void> {
  useAppearanceStore.setState({ preference });
  await secureStorage.set(APPEARANCE_KEY, preference);
}

/** Test seam: forget the loaded choice so each test starts from a cold app. */
export function resetAppearanceForTests(): void {
  useAppearanceStore.setState(INITIAL);
}
