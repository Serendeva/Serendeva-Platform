import { View, Text, StyleSheet } from 'react-native';
import { colours } from '../tokens/colours';
import { spacing } from '../tokens/spacing';
import { radii } from '../tokens/radii';

interface BadgeProps {
  readonly label: string;
}

export function Badge({ label }: BadgeProps) {
  return (
    <View style={styles.badge}>
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: colours.primary,
    borderRadius: radii.full,
    paddingVertical: spacing.xs / 2,
    paddingHorizontal: spacing.sm,
    alignSelf: 'flex-start',
  },
  text: {
    color: colours.text,
    fontSize: 12,
    fontWeight: '600',
  },
});
