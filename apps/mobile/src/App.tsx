import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet } from 'react-native';
import { queryClient } from './core/infrastructure/cache/queryClient';
import { BootSplash } from './core/navigation/BootSplash';
import { RootNavigator } from './core/navigation/RootNavigator';
import { useAppFonts } from './design-system';

/** App root: global providers around the navigation tree. */
export default function App(): ReactElement {
  // Held on the splash until the fonts are loaded or have failed to (then the system font is used).
  const fontsReady = useAppFonts();

  return (
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          {/* The app is dark throughout; the default dark status-bar text would vanish on it. */}
          <StatusBar style="dark" />
          {fontsReady ? <RootNavigator /> : <BootSplash />}
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
