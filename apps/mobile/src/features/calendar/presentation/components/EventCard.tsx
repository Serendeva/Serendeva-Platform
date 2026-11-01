import type { ReactElement } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  fonts,
  makeStyles,
  radii,
  Skeleton,
  spacing,
  typography,
} from '../../../../design-system';
import { occasionLabel } from '../../../outfits';
import type { CalendarEvent } from '../../domain/entities/CalendarEvent';
import { usePlannedOutfits } from '../hooks/useCalendar';
import { eventTimes } from '../utils/dates';
import { describeCalendarError } from '../utils/errors';

interface EventCardProps {
  readonly event: CalendarEvent;
  /** The day being looked at, `YYYY-MM-DD`: an outfit counts as planned if it is for this day. */
  readonly day: string;
  /** Opens the form to change the event; absent for an event Google owns. */
  readonly onEdit?: () => void;
}

const PREVIEW = { width: 48, height: 60 } as const;

/** One event of the day: when and where, what to wear it for, and the outfit planned for it. */
export function EventCard({
  event,
  day,
  onEdit,
}: EventCardProps): ReactElement {
  const styles = useStyles();
  const planned = usePlannedOutfits(event.id);
  const outfit = planned.data?.find(row => row.date === day);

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

      <View style={styles.outfit}>
        {planned.isPending ? (
          <Skeleton height={PREVIEW.height} radius="md" />
        ) : outfit ? (
          <View
            accessible
            accessibilityLabel={`Planned outfit: ${outfit.name ?? 'Suggested look'}`}
            style={styles.planned}
          >
            <View style={styles.preview}>
              {outfit.previewUrl ? (
                <Image
                  source={{ uri: outfit.previewUrl }}
                  style={styles.previewImage}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                />
              ) : null}
            </View>
            <View style={styles.plannedText}>
              <Text style={styles.outfitName}>
                {outfit.name ?? 'Suggested look'}
              </Text>
              <Badge label="Planned" />
            </View>
          </View>
        ) : planned.data === undefined ? null : (
          <Text style={styles.noOutfit}>No outfit planned yet</Text>
        )}
        {planned.isError ? (
          <View style={styles.plannedError}>
            <Text style={styles.noOutfit} accessibilityRole="alert">
              {planned.data === undefined
                ? 'Couldn’t load planned outfits'
                : 'Couldn’t refresh planned outfits. Showing the last update.'}
            </Text>
            <Text style={styles.noOutfit}>
              {describeCalendarError(planned.error)}
            </Text>
            <Button
              title="Try again"
              variant="secondary"
              accessibilityLabel={`Retry planned outfits for ${event.title}`}
              onPress={() => void planned.refetch()}
              loading={planned.isFetching}
              disabled={planned.isFetching}
            />
          </View>
        ) : null}
      </View>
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
    planned: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    plannedError: {
      gap: spacing.sm,
    },
    preview: {
      ...PREVIEW,
      borderRadius: radii.md,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    previewImage: {
      width: '100%',
      height: '100%',
    },
    plannedText: {
      flex: 1,
      gap: spacing.xs,
    },
    outfitName: {
      ...typography.body,
      fontFamily: fonts.semiBold,
      color: colours.text,
    },
    noOutfit: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
