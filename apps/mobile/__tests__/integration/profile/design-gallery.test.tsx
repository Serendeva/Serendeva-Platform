import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as kit from '../../../src/design-system';
import { renderSignedInApp } from '../../helpers/app';

/** Kit pieces drawn on screen; providers, the gallery itself and hooks are not pieces. */
const NOT_PIECES = new Set([
  'ThemeProvider',
  'ToastProvider',
  'DesignGalleryScreen',
]);
const PIECES = Object.entries(kit)
  .filter(
    ([name, value]) =>
      /^[A-Z][a-z]/.test(name) &&
      typeof value === 'function' &&
      !NOT_PIECES.has(name),
  )
  .map(([name]) => name);

/** React Native declares `__DEV__` as a constant; a test flips the global behind it. */
const flags = globalThis as unknown as { __DEV__: boolean };

async function openGallery(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Design gallery' }),
  );
  await screen.findByRole('header', { name: 'Design gallery' });
}

const background = (): unknown =>
  StyleSheet.flatten(screen.getByTestId('design-gallery').props.style);

describe('design gallery', () => {
  const devFlag = flags.__DEV__;
  afterEach(() => {
    flags.__DEV__ = devFlag;
  });

  it('has a section for every piece the kit exports', async () => {
    await render(
      <SafeAreaProvider>
        <kit.DesignGalleryScreen onBack={jest.fn()} />
      </SafeAreaProvider>,
    );

    expect(PIECES.length).toBeGreaterThan(15);
    const missing = PIECES.filter(
      name => !screen.queryByRole('header', { name }),
    );
    expect(missing).toEqual([]);
  });

  it('opens from Profile in a development build, and goes back', async () => {
    await renderSignedInApp();
    await openGallery();

    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));

    expect(
      await screen.findByRole('button', { name: 'Design gallery' }),
    ).toBeOnTheScreen();
  });

  it('switches the whole screen between light and dark', async () => {
    await render(
      <SafeAreaProvider>
        <kit.DesignGalleryScreen onBack={jest.fn()} />
      </SafeAreaProvider>,
    );
    expect(background()).toMatchObject({
      backgroundColor: kit.lightColours.background,
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Dark' }));

    expect(background()).toMatchObject({
      backgroundColor: kit.darkColours.background,
    });
  });

  it('shows its toasts', async () => {
    await render(
      <SafeAreaProvider>
        <kit.DesignGalleryScreen onBack={jest.fn()} />
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Show a toast' }));

    expect(screen.getByText('Your shirt is ready.')).toBeOnTheScreen();
  });

  it('is not offered in a production build', async () => {
    flags.__DEV__ = false;
    await renderSignedInApp();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
    await screen.findByRole('button', { name: 'Download my data' });

    expect(screen.queryByRole('button', { name: 'Design gallery' })).toBeNull();
  });
});
