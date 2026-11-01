import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing } from '../tokens/spacing';
import { typography } from '../tokens/typography';
import { Button } from './Button';
import { makeStyles } from '../theme/makeStyles';

interface EmptyStateProps {
  readonly title: string;
  readonly message: string;
  /** The one thing the person can do about it, e.g. "Try again" or "Add your first item". */
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

/** Fills the space where content would be when there is none: nothing yet, nothing matching, or a failure. */
export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: EmptyStateProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <Button title={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
      gap: spacing.sm,
    },
    title: {
      ...typography.h2,
      color: colours.text,
      textAlign: 'center',
    },
    message: {
      ...typography.body,
      color: colours.textSecondary,
      textAlign: 'center',
    },
    action: {
      marginTop: spacing.md,
      alignSelf: 'stretch',
    },
  }),
);
