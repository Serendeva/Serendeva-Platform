import { type ReactNode } from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';

interface ButtonProps {
  readonly title: string;
  readonly onPress: () => void;
  readonly variant?: 'primary' | 'secondary';
  readonly disabled?: boolean;
  readonly children?: ReactNode;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
}: ButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[styles.base, variant === 'secondary' && styles.secondary]}
    >
      <Text style={styles.text}>{title}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colours.primary,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    alignItems: 'center',
  },
  secondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colours.primary,
  },
  text: {
    color: colours.text,
    fontSize: 16,
    fontWeight: '600',
  },
});
