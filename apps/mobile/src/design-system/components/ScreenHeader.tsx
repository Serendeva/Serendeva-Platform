import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { typography } from '../tokens/typography';

interface ScreenHeaderProps {
  readonly title: string;
  /** A short line under the title, e.g. "14 pieces". */
  readonly subtitle?: string;
  /** One control on the right, e.g. an "Add" button. */
  readonly action?: ReactNode;
}

/** The title row every tab starts with, so the tabs read as one app. */
export function ScreenHeader({ title, subtitle, action }: ScreenHeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.text}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {action ?? null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  text: {
    flexShrink: 1,
  },
  title: {
    ...typography.h1,
    color: colours.text,
  },
  subtitle: {
    ...typography.bodySmall,
    color: colours.textSecondary,
  },
});
