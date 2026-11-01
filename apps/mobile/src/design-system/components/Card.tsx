import { type ReactNode, type ReactElement } from 'react';
import { View, StyleSheet } from 'react-native';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';
import { elevation1 } from '../tokens/elevation';
import { makeStyles } from '../theme/makeStyles';

interface CardProps {
  readonly children: ReactNode;
  readonly style?: object;
}

export function Card({ children, style }: CardProps): ReactElement {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    card: {
      backgroundColor: colours.surface,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colours.border,
      padding: spacing.md,
      ...elevation1,
    },
  }),
);
