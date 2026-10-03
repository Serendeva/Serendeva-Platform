import { render, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import App from '../../App';
import { resetAuthForTests } from '../../src/features/auth/store/auth.store';
import { mockFetch, ok, type FetchMock } from './http';

export const TEST_USER = {
  id: 'usr_1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER',
  isVerified: true,
};

/**
 * Launches the real App as a returning, signed-in user and waits for the first screen
 * (the wardrobe). Only the session refresh is answered; a test that expects other requests
 * adds its own handling to the returned fetch mock.
 */
export async function renderSignedInApp(): Promise<FetchMock> {
  resetAuthForTests();
  await SecureStore.setItemAsync('serendeva.auth.refreshToken', 'refresh-1');
  await SecureStore.setItemAsync(
    'serendeva.auth.user',
    JSON.stringify(TEST_USER),
  );

  const fetchMock = mockFetch();
  fetchMock.mockImplementation(async url => {
    if (url.endsWith('/auth/refresh')) {
      return ok({ accessToken: 'access-2', refreshToken: 'refresh-2' });
    }
    throw new Error(`Unexpected request: ${url}`);
  });

  await render(<App />);
  await screen.findByRole('header', { name: 'Wardrobe' });
  return fetchMock;
}
