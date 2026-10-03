import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colours, spacing, typography } from '../../design-system';

/** Shown while the stored session is being checked at launch, before any navigator mounts. */
export function BootSplash() {
  return (
    <View style={styles.container}>
      <Text style={styles.brand}>Séréndeva</Text>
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
  brand: {
    ...typography.h1,
    color: colours.primary,
  },
});
