/**
 * Playfair Display (display, >= 24) + Inter (UI). Family names match the @expo-google-fonts
 * packages and are loaded by `useAppFonts`; if loading fails the system font is used
 * (AGENTS/DESIGN_SYSTEM.md §3.2).
 */
export const fonts = {
  displayBold: 'PlayfairDisplay_700Bold',
  displaySemiBold: 'PlayfairDisplay_600SemiBold',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
} as const;

export const typography = {
  display: {
    fontFamily: fonts.displayBold,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -0.8,
  },
  h1: { fontFamily: fonts.displaySemiBold, fontSize: 30, lineHeight: 36 },
  h2: { fontFamily: fonts.displaySemiBold, fontSize: 24, lineHeight: 30 },
  metric: {
    fontFamily: fonts.displayBold,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -1.6,
  },
  heading: { fontFamily: fonts.medium, fontSize: 20, lineHeight: 28 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodySmall: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  /** Buttons, nav, eyebrows, field labels: the signature 12 px tracked semibold. */
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.2,
  },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  /** The wordmark: Playfair SemiBold, tracking -0.05 em (splash size; DESIGN_SYSTEM.md §1). */
  wordmark: {
    fontFamily: fonts.displaySemiBold,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -1.6,
  },
  /** The wordmark at the top of the auth screens. */
  wordmarkSmall: {
    fontFamily: fonts.displaySemiBold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -1.2,
  },
} as const;
