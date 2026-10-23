import { render, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import App from '../../App';
import {
  onboardingKey,
  resetOnboardingForTests,
} from '../../src/features/onboarding';
import { resetAppearanceForTests } from '../../src/core/infrastructure/appearance/appearanceStore';
import { resetAuthForTests } from '../../src/features/auth/store/auth.store';
import type { AvatarResponse } from '@serendeva/types';
import type { Garment } from '../../src/features/wardrobe/types';
import { fakeBackend, type FakeBackend } from './backend';
import { mockFetch } from './http';

export const TEST_USER = {
  id: 'usr_1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER',
  isVerified: true,
};

/**
 * Launches the real App as a returning, signed-in user against a fake backend, and waits
 * for the first screen (the wardrobe). `prepare` runs before launch, e.g. to make a route fail.
 */
export async function renderSignedInApp(
  options: {
    garments?: Garment[];
    avatar?: AvatarResponse | null;
    prepare?: (backend: FakeBackend) => void;
    /**
     * Whether this phone has already shown the first-run flow to the account. Defaults to true:
     * most suites are about a returning person, and some start from an empty wardrobe.
     */
    hasSeenOnboarding?: boolean;
    /** False when the app is expected to open somewhere other than the wardrobe (a tapped push). */
    landsOnWardrobe?: boolean;
  } = {},
): Promise<FakeBackend> {
  resetAuthForTests();
  resetAppearanceForTests();
  resetOnboardingForTests();
  await SecureStore.setItemAsync('serendeva.auth.refreshToken', 'refresh-1');
  await SecureStore.setItemAsync(
    'serendeva.auth.user',
    JSON.stringify(TEST_USER),
  );

  if (options.hasSeenOnboarding !== false) {
    await SecureStore.setItemAsync(onboardingKey(TEST_USER.id), '1');
  }

  const backend = fakeBackend(
    mockFetch(),
    options.garments,
    options.avatar ?? null,
  );
  options.prepare?.(backend);

  await render(<App />);
  if (options.landsOnWardrobe !== false) {
    await screen.findByRole('header', { name: 'Wardrobe' });
  }
  return backend;
}
