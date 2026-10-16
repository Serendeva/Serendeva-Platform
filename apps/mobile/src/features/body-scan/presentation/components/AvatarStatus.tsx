import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colours, radii, spacing, typography } from '../../../../design-system';

/** Shown while the AI worker builds the avatar. Safe to leave: the result arrives on its own. */
export function AvatarGenerating() {
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colours.primary} />
      <Text style={styles.title}>Making your avatar…</Text>
      <Text style={styles.body}>
        This usually takes a minute or two. You can leave this screen — it will
        be ready when you come back.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colours.border,
    backgroundColor: colours.surface,
  },
  title: {
    ...typography.body,
    fontWeight: '600',
    color: colours.text,
  },
  body: {
    ...typography.body,
    color: colours.textSecondary,
    textAlign: 'center',
  },
});
