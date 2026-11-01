import type { ReactElement, ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { makeStyles, spacing } from '../../../design-system';

interface StepLayoutProps {
  readonly children: ReactNode;
  /** The buttons, kept below the content. */
  readonly actions: ReactNode;
}

/** The frame every step shares: content that scrolls, and its actions underneath. */
export function StepLayout({
  children,
  actions,
}: StepLayoutProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
      <View style={styles.actions}>{actions}</View>
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    root: {
      flex: 1,
    },
    content: {
      padding: spacing.lg,
      gap: spacing.lg,
    },
    actions: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.md,
      gap: spacing.sm,
    },
  }),
);
