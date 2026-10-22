import { DefaultTheme, type Theme } from '@react-navigation/native';
import { colours, fonts } from '../../design-system';

/** React Navigation chrome (headers, tab bar, screen background) in the Atelier palette. */
export const navigationTheme: Theme = {
  ...DefaultTheme,
  dark: false,
  colors: {
    ...DefaultTheme.colors,
    primary: colours.text,
    background: colours.background,
    card: colours.background,
    text: colours.text,
    border: colours.border,
    notification: colours.accentText,
  },
  fonts: {
    regular: { fontFamily: fonts.regular, fontWeight: '400' },
    medium: { fontFamily: fonts.medium, fontWeight: '500' },
    bold: { fontFamily: fonts.semiBold, fontWeight: '600' },
    heavy: { fontFamily: fonts.semiBold, fontWeight: '600' },
  },
};
