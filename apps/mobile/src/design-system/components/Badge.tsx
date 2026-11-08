import type { ReactElement } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { fonts } from '../tokens/typography';
import { makeStyles } from '../theme/makeStyles';

interface BadgeProps {
  readonly label: string;
  /** `primary` draws attention; `neutral` labels quietly; `error` flags a problem. */
  readonly tone?: 'primary' | 'neutral' | 'error';
}

export function Badge({ label, tone = 'primary' }: BadgeProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={[styles.badge, styles[tone]]}>
      <Text style={[styles.text, tone !== 'primary' && styles.textOnDark]}>
        {label}
      </Text>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    badge: {
      borderRadius: radii.full,
      paddingVertical: spacing.xs / 2,
      paddingHorizontal: spacing.sm,
      alignSelf: 'flex-start',
      borderWidth: 1,
    },
    primary: {
      backgroundColor: colours.primary,
      borderColor: colours.primary,
    },
    neutral: {
      backgroundColor: colours.surface,
      borderColor: colours.border,
    },
    error: {
      backgroundColor: colours.surface,
      borderColor: colours.error,
    },
    text: {
      color: colours.onPrimary,
      fontFamily: fonts.semiBold,
      fontSize: 12,
    },
    textOnDark: {
      color: colours.text,
    },
  }),
);
