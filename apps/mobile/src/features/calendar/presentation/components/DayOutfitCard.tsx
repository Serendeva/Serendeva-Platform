import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  makeStyles,
  Skeleton,
  spacing,
  typography,
} from '../../../../design-system';
import type { PlannedOutfit } from '../../domain/entities/CalendarEvent';
import { PlannedOutfitBlock } from './PlannedOutfitBlock';

interface DayOutfitCardProps {
  /** "Wednesday 11 November": the day the card is for. */
  readonly dayLabel: string;
  /** The day's own outfit (no event), when one is planned. */
  readonly plan?: PlannedOutfit;
  /** Whether the plan has been read: no plan is shown, or offered, before it is known. */
  readonly planState: 'loading' | 'ready' | 'failed';
  readonly onPlan: () => void;
  readonly onChangePlan: () => void;
  readonly onRemovePlan: () => void;
  /** True while the day's outfit is being taken off. */
  readonly isRemoving: boolean;
}

const PREVIEW_HEIGHT = 60;
/** Says which plan each button is for, as the event card names its event. */
const TARGET = 'this day';

/** The outfit for a day with no event (BL-132): one per day, planned, changed or removed here. */
export function DayOutfitCard({
  dayLabel,
  plan,
  planState,
  onPlan,
  onChangePlan,
  onRemovePlan,
  isRemoving,
}: DayOutfitCardProps): ReactElement | null {
  const styles = useStyles();
  // The calendar says the plan could not be read, with a retry: offering to plan now could clash.
  if (planState === 'failed') return null;

  return (
    <Card style={styles.card}>
      <View style={styles.titles}>
        <Text style={styles.title} accessibilityRole="header">
          Outfit for this day
        </Text>
        <Text style={styles.day}>{dayLabel}</Text>
      </View>
      <View style={styles.outfit}>
        {planState === 'loading' ? (
          <Skeleton height={PREVIEW_HEIGHT} radius="md" />
        ) : plan ? (
          <PlannedOutfitBlock
            plan={plan}
            eventTitle={TARGET}
            caption={null}
            onChange={onChangePlan}
            onRemove={onRemovePlan}
            isRemoving={isRemoving}
          />
        ) : (
          <View style={styles.none}>
            <Text style={styles.noOutfit}>No outfit planned yet</Text>
            <Button
              title="Plan outfit"
              variant="secondary"
              size="sm"
              accessibilityLabel={`Plan outfit for ${TARGET}`}
              onPress={onPlan}
            />
          </View>
        )}
      </View>
    </Card>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    card: {
      gap: spacing.sm,
    },
    titles: {
      gap: spacing.xs / 2,
    },
    title: {
      ...typography.h2,
      color: colours.text,
    },
    day: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    outfit: {
      borderTopWidth: 1,
      borderTopColor: colours.border,
      paddingTop: spacing.sm,
    },
    none: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: spacing.xs,
    },
    noOutfit: {
      flex: 1,
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
