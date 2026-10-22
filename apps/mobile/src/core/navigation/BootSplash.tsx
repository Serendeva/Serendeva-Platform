import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Wordmark, colours, spacing } from '../../design-system';

/** Shown while the fonts load and the stored session is checked at launch, before any navigator mounts. */
export function BootSplash() {
  return (
    <View style={styles.container}>
      <Wordmark />
      <ActivityIndicator color={colours.primary} accessibilityLabel="Loading" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    backgroundColor: colours.background,
  },
});
