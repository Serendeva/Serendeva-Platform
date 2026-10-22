import { useMemo } from 'react';
import { DarkTheme, DefaultTheme, type Theme } from '@react-navigation/native';
import { fonts, useTheme } from '../../design-system';

const FONTS = {
  regular: { fontFamily: fonts.regular, fontWeight: '400' },
  medium: { fontFamily: fonts.medium, fontWeight: '500' },
  bold: { fontFamily: fonts.semiBold, fontWeight: '600' },
  heavy: { fontFamily: fonts.semiBold, fontWeight: '600' },
} as const;

/** React Navigation chrome (headers, tab bar, screen background) in the Atelier palette in force. */
export function useNavigationTheme(): Theme {
  const { colours, isDark } = useTheme();
  return useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: colours.text,
        background: colours.background,
        card: colours.background,
        text: colours.text,
        border: colours.border,
        notification: colours.accentText,
      },
      fonts: FONTS,
    };
  }, [colours, isDark]);
}
