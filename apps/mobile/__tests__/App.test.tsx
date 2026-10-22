import { render, screen } from '@testing-library/react-native';
import App from '../App';
import { resetAuthForTests } from '../src/features/auth/store/auth.store';
import { mockFetch } from './helpers/http';

// Smoke test: the root component mounts with all its providers and lands somewhere real.
// (Rendered through Testing Library so the tree is unmounted afterwards — a root that is
// never unmounted leaves React's scheduler running and stops Jest from exiting.)
test('boots to the sign-in screen on a fresh install', async () => {
  mockFetch();
  resetAuthForTests();

  await render(<App />);

  expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
});
