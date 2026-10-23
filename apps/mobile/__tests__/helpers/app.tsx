import { render, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import App from '../../App';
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
    /** False when the app is expected to open somewhere other than the wardrobe (a tapped push). */
    landsOnWardrobe?: boolean;
  } = {},
): Promise<FakeBackend> {
  resetAuthForTests();
  resetAppearanceForTests();
  await SecureStore.setItemAsync('serendeva.auth.refreshToken', 'refresh-1');
  await SecureStore.setItemAsync(
    'serendeva.auth.user',
    JSON.stringify(TEST_USER),
  );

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
