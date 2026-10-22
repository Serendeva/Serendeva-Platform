import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet } from 'react-native';
import { queryClient } from './core/infrastructure/cache/queryClient';
import { BootSplash } from './core/navigation/BootSplash';
import { RootNavigator } from './core/navigation/RootNavigator';
import {
  ThemeProvider,
  useAppFonts,
  useTheme,
  type AppearancePreference,
} from './design-system';

/**
 * How the app looks. Still light everywhere: screens move to the theme in steps, and one that has
 * not would stay light on a dark background. The last step changes this to `system`.
 */
const APPEARANCE: AppearancePreference = 'light';

/** Status-bar text must contrast with the page: dark text on light, light text on dark. */
function ThemedStatusBar(): ReactElement {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

/** App root: global providers around the navigation tree. */
export default function App(): ReactElement {
  // Held on the splash until the fonts are loaded or have failed to (then the system font is used).
  const fontsReady = useAppFonts();

  return (
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <ThemeProvider preference={APPEARANCE}>
            <ThemedStatusBar />
            {fontsReady ? <RootNavigator /> : <BootSplash />}
          </ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
