import { useFonts } from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from '@expo-google-fonts/inter';
import {
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
} from '@expo-google-fonts/playfair-display';
import { fonts } from './tokens/typography';

// Keyed by the family names in the typography tokens, so a style and its font file cannot drift apart.
const FONT_FILES = {
  [fonts.displayBold]: PlayfairDisplay_700Bold,
  [fonts.displaySemiBold]: PlayfairDisplay_600SemiBold,
  [fonts.regular]: Inter_400Regular,
  [fonts.medium]: Inter_500Medium,
  [fonts.semiBold]: Inter_600SemiBold,
};

/**
 * Loads the app's fonts. True once they are loaded, or once loading has failed: a failed load
 * leaves the system font in place, which is better than holding the app on the splash for good.
 */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(FONT_FILES);
  return loaded || error !== null;
}
