import { render, screen } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import App from '../App';
import { resetAuthForTests } from '../src/features/auth/store/auth.store';
import { mockFetch } from './helpers/http';

const mockUseFonts = jest.mocked(useFonts);

// Smoke test: the root component mounts with all its providers and lands somewhere real.
// (Rendered through Testing Library so the tree is unmounted afterwards — a root that is
// never unmounted leaves React's scheduler running and stops Jest from exiting.)
describe('App', () => {
  // jest.setup.ts has fonts load at once; put that back after each test overrides it.
  afterEach(() => {
    mockUseFonts.mockImplementation(() => [true, null]);
  });

  it('boots to the sign-in screen on a fresh install', async () => {
    mockFetch();
    resetAuthForTests();

    await render(<App />);

    expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
  });

  it('holds on the boot splash, with no sign-in screen, while the fonts load', async () => {
    mockFetch();
    resetAuthForTests();
    mockUseFonts.mockImplementation(() => [false, null]);

    await render(<App />);

    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
    expect(screen.queryByText('Welcome back.')).toBeNull();
  });

  it('goes on to the app when the fonts fail to load, in the system font', async () => {
    mockFetch();
    resetAuthForTests();
    mockUseFonts.mockImplementation(() => [
      false,
      new Error('no network for fonts'),
    ]);

    await render(<App />);

    expect(await screen.findByText('Welcome back.')).toBeOnTheScreen();
  });
});
