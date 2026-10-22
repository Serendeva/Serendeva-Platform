import { StyleSheet, Text } from 'react-native';
import { Card, colours, spacing, typography } from '../../../design-system';

type EventCardProps = {
  title: string;
  date: string;
  location?: string;
  dressCode?: string;
};

export function EventCard({
  title,
  date,
  location,
  dressCode,
}: EventCardProps) {
  return (
    <Card style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.detail}>{date}</Text>
      {location ? <Text style={styles.detail}>{location}</Text> : null}
      {dressCode ? <Text style={styles.detail}>{dressCode}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginVertical: spacing.sm,
    gap: spacing.xs,
  },
  title: {
    ...typography.heading,
    color: colours.text,
  },
  detail: {
    ...typography.bodySmall,
    color: colours.textSecondary,
  },
});
