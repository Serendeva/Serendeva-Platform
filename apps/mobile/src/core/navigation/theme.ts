import { DarkTheme, type Theme } from '@react-navigation/native';
import { colours } from '../../design-system';

/** React Navigation chrome (headers, tab bar, screen background) in the app's own palette. */
export const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colours.primary,
    background: colours.background,
    card: colours.surface,
    text: colours.text,
    border: colours.border,
    notification: colours.primary,
  },
};
