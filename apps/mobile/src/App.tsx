import { useEffect, type ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet } from 'react-native';
import {
  loadAppearance,
  useAppearanceStore,
} from './core/infrastructure/appearance/appearanceStore';
import { queryClient } from './core/infrastructure/cache/queryClient';
import { BootSplash } from './core/navigation/BootSplash';
import { RootNavigator } from './core/navigation/RootNavigator';
import {
  ThemeProvider,
  ToastProvider,
  useAppFonts,
  useTheme,
} from './design-system';

/** Status-bar text must contrast with the page: dark text on light, light text on dark. */
function ThemedStatusBar(): ReactElement {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

/** App root: global providers around the navigation tree. */
export default function App(): ReactElement {
  // Held on the splash until the fonts are loaded or have failed to (then the system font is used),
  // and until the person's light/dark choice is read, so the first frame is already the right theme.
  const fontsReady = useAppFonts();
  const preference = useAppearanceStore(s => s.preference);
  const appearanceReady = useAppearanceStore(s => s.isLoaded);
  useEffect(() => {
    void loadAppearance();
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <ThemeProvider preference={preference}>
            <ThemedStatusBar />
            <ToastProvider>
              {fontsReady && appearanceReady ? (
                <RootNavigator />
              ) : (
                <BootSplash />
              )}
            </ToastProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
