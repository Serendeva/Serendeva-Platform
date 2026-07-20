import { type ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';

interface CardProps {
  readonly children: ReactNode;
  readonly style?: object;
}

export function Card({ children, style }: CardProps) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colours.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
});
