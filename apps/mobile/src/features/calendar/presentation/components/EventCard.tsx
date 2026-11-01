import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  makeStyles,
  Skeleton,
  spacing,
  typography,
} from '../../../../design-system';
import { occasionLabel } from '../../../outfits';
import type {
  CalendarEvent,
  PlannedOutfit,
} from '../../domain/entities/CalendarEvent';
import { eventTimes, parseDayKey } from '../utils/dates';
import { eventDaysInZone } from '../utils/eventDays';
import { PlannedOutfitBlock } from './PlannedOutfitBlock';

interface EventCardProps {
  readonly event: CalendarEvent;
  /** The day being looked at, `YYYY-MM-DD`; a plan for another day of the event says which day it is for. */
  readonly day: string;
  /** The outfit planned for this event, on whichever of its days; undefined when there is none. */
  readonly plan?: PlannedOutfit;
  /**
   * Whether the plan has been read: `failed` hides the outfit area, because offering to plan
   * over a plan that could not be read would only run into a conflict.
   */
  readonly planState: 'loading' | 'ready' | 'failed';
  /** Opens the form to change the event; absent for an event Google owns. */
  readonly onEdit?: () => void;
  readonly onPlan: () => void;
  readonly onChangePlan: () => void;
  readonly onRemovePlan: () => void;
  /** True while this event's plan is being taken off. */
  readonly isRemoving: boolean;
}

const PREVIEW_HEIGHT = 60;
const CAPTION_FORMAT = {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
} as const;

/** "For Saturday 8 November" when the plan is for another day than the card's, or the event spans days. */
function planCaption(
  event: CalendarEvent,
  plan: PlannedOutfit,
  day: string,
): string | null {
  const isForOtherDay = plan.date !== day || eventDaysInZone(event).length > 1;
  return isForOtherDay
    ? `For ${parseDayKey(plan.date).toLocaleDateString('en-GB', CAPTION_FORMAT)}`
    : null;
}

/** One event of the day: when and where, what to wear it for, and the outfit planned for it. */
export function EventCard({
  event,
  day,
  plan,
  planState,
  onEdit,
  onPlan,
  onChangePlan,
  onRemovePlan,
  isRemoving,
}: EventCardProps): ReactElement {
  const styles = useStyles();

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <View style={styles.titles}>
          <Text style={styles.time}>{eventTimes(event)}</Text>
          <Text style={styles.title}>{event.title}</Text>
          {event.location ? (
            <Text style={styles.detail}>{event.location}</Text>
          ) : null}
        </View>
        <View style={styles.badges}>
          {onEdit ? (
            <Button
              title="Edit"
              variant="ghost"
              size="sm"
              accessibilityLabel={`Edit ${event.title}`}
              onPress={onEdit}
            />
          ) : null}
          {event.occasion ? (
            <Badge label={occasionLabel(event.occasion)} tone="neutral" />
          ) : null}
          {event.isFromGoogle ? <Badge label="Google" tone="neutral" /> : null}
        </View>
      </View>
      {event.dressCode ? (
        <Text style={styles.detail}>Dress code: {event.dressCode}</Text>
      ) : null}

      {planState === 'failed' ? null : (
        <View style={styles.outfit}>
          {planState === 'loading' ? (
            <Skeleton height={PREVIEW_HEIGHT} radius="md" />
          ) : plan ? (
            <PlannedOutfitBlock
              plan={plan}
              eventTitle={event.title}
              caption={planCaption(event, plan, day)}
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
                accessibilityLabel={`Plan outfit for ${event.title}`}
                onPress={onPlan}
              />
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    card: {
      gap: spacing.sm,
    },
    top: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    titles: {
      flex: 1,
      gap: spacing.xs / 2,
    },
    time: {
      ...typography.label,
      color: colours.textSecondary,
    },
    title: {
      ...typography.h2,
      color: colours.text,
    },
    detail: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    badges: {
      alignItems: 'flex-end',
      gap: spacing.xs,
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
