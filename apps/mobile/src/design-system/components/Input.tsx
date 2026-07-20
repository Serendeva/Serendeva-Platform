import { TextInput, StyleSheet } from 'react-native';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';

interface InputProps {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly placeholder?: string;
  readonly secureTextEntry?: boolean;
}

export function Input({
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
}: InputProps) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      secureTextEntry={secureTextEntry}
      placeholderTextColor={colours.textSecondary}
      style={styles.input}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colours.surface,
    color: colours.text,
    borderWidth: 1,
    borderColor: colours.border,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    fontSize: 16,
  },
});
