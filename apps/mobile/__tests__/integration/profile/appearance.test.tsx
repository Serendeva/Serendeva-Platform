import { StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { darkColours, lightColours } from '../../../src/design-system';
import { renderSignedInApp } from '../../helpers/app';

const APPEARANCE_KEY = 'serendeva.appearance';

async function openProfile(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await screen.findByLabelText('Garments: 14');
}

/** The figures' cell, which is drawn on the theme's `surface`. */
function figureBackground(): unknown {
  return StyleSheet.flatten(screen.getByLabelText('Garments: 14').props.style)
    .backgroundColor;
}

// Light, dark or the phone's setting, chosen in Profile, in the real App (signed in).
describe('appearance', () => {
  it('follows the phone until the person chooses', async () => {
    await renderSignedInApp();
    await openProfile();

    expect(
      screen.getByRole('button', { name: 'System', selected: true }),
    ).toBeOnTheScreen();
    expect(figureBackground()).toBe(lightColours.surface);
    expect(await SecureStore.getItemAsync(APPEARANCE_KEY)).toBeNull();
  });

  it('switches the whole app to dark at once, and remembers it', async () => {
    await renderSignedInApp();
    await openProfile();

    await fireEvent.press(screen.getByRole('button', { name: 'Dark' }));

    expect(
      screen.getByRole('button', { name: 'Dark', selected: true }),
    ).toBeOnTheScreen();
    expect(figureBackground()).toBe(darkColours.surface);
    expect(await SecureStore.getItemAsync(APPEARANCE_KEY)).toBe('dark');
  });

  it('opens in the remembered choice', async () => {
    await SecureStore.setItemAsync(APPEARANCE_KEY, 'dark');

    await renderSignedInApp();
    await openProfile();

    expect(
      screen.getByRole('button', { name: 'Dark', selected: true }),
    ).toBeOnTheScreen();
    expect(figureBackground()).toBe(darkColours.surface);
  });

  it('goes back to light when asked, whatever the phone says', async () => {
    await SecureStore.setItemAsync(APPEARANCE_KEY, 'dark');
    await renderSignedInApp();
    await openProfile();

    await fireEvent.press(screen.getByRole('button', { name: 'Light' }));

    expect(figureBackground()).toBe(lightColours.surface);
    expect(await SecureStore.getItemAsync(APPEARANCE_KEY)).toBe('light');
  });
});
