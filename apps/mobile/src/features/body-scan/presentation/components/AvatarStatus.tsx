import type { ReactElement } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  makeStyles,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';

/**
 * Shown on the stage while the AI worker builds the avatar. Safe to leave: the result arrives on
 * its own.
 */
export function AvatarGenerating(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  return (
    <View style={styles.content} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colours.primary} />
      <Text style={styles.title}>Making your avatar…</Text>
      <Text style={styles.body}>
        This usually takes a minute or two. You can leave this screen — it will
        be ready when you come back.
      </Text>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      padding: spacing.xl,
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
  }),
);
