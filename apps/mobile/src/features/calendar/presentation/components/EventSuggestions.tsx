import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { isApiError } from '../../../../core/api/errors';
import {
  Button,
  JobStatus,
  makeStyles,
  spacing,
  typography,
} from '../../../../design-system';
import {
  describeOutfitError,
  isDailyLimit,
  useEventOutfits,
} from '../../../outfits';
import { OutfitPickRow, OutfitPickRowSkeleton } from './OutfitPickRow';

interface EventSuggestionsProps {
  readonly calendarEventId: string;
  /** The event has a latitude and longitude, so the run can use the forecast there. */
  readonly hasPlace: boolean;
  readonly chosenId: string | null;
  /** The outfit planned for the event now, tagged "planned now". */
  readonly plannedId: string | null;
  /** Outfits already listed as kept, so none is listed twice. */
  readonly exclude: ReadonlySet<string>;
  /** Made for the same kind of occasion as the event. */
  readonly isMatch: (occasion: string | null) => boolean;
  readonly onChoose: (outfitId: string) => void;
}

/** A retry cannot change these answers: the day's runs are spent, or the event is gone. */
function canTryAgain(error: unknown): boolean {
  return !isDailyLimit(error) && !isApiError(error, 'CALENDAR_EVENT_NOT_FOUND');
}

/**
 * Outfits the AI suggests for one event (N7), to plan one as it is. Nothing is asked until the
 * person asks: a request can start a run, which counts against the day's suggestion limit.
 */
export function EventSuggestions({
  calendarEventId,
  hasPlace,
  chosenId,
  plannedId,
  exclude,
  isMatch,
  onChoose,
}: EventSuggestionsProps): ReactElement {
  const styles = useStyles();
  const { suggestions, isAsked, ask } = useEventOutfits(calendarEventId);

  const renderBody = (): ReactElement => {
    if (!isAsked) {
      return (
        <Button
          title="Suggest outfits for this event"
          variant="secondary"
          onPress={ask}
        />
      );
    }
    if (suggestions.isPending) {
      return (
        <View
          accessible
          accessibilityLabel="Loading suggestions"
          accessibilityLiveRegion="polite"
        >
          <OutfitPickRowSkeleton />
        </View>
      );
    }
    // A failed refresh keeps the suggestions already there; one that ends a wait is shown.
    if (
      suggestions.data === undefined ||
      (suggestions.isError && suggestions.data.status === 'generating')
    ) {
      return (
        <View style={styles.section}>
          <Text style={styles.note} accessibilityRole="alert">
            {describeOutfitError(suggestions.error)}
          </Text>
          {canTryAgain(suggestions.error) ? (
            <Button
              title="Try again"
              variant="secondary"
              size="sm"
              loading={suggestions.isFetching}
              onPress={ask}
            />
          ) : null}
        </View>
      );
    }
    if (suggestions.data.status === 'generating') {
      return (
        <JobStatus
          state="processing"
          title="Suggestions for this event"
          message="Choosing from your wardrobe for this event. This can take a minute."
          action={{
            label: 'Check again',
            onPress: () => void suggestions.refetch(),
          }}
        />
      );
    }
    if (suggestions.data.status === 'failed') {
      return (
        <JobStatus
          state="failed"
          title="Suggestions for this event"
          message="Couldn’t choose outfits this time. Trying again counts as one of today’s suggestions."
          action={{ label: 'Try again', onPress: ask }}
        />
      );
    }
    if (suggestions.data.outfits.length === 0) {
      return (
        <Text style={styles.note}>
          No suggestions for this event yet. Add a few more pieces to your
          wardrobe, or choose a saved outfit.
        </Text>
      );
    }
    const outfits = suggestions.data.outfits.filter(
      outfit => !exclude.has(outfit.id),
    );
    return (
      <>
        {outfits.length === 0 ? (
          <Text style={styles.note}>
            You’ve saved every suggestion. They are in your saved outfits.
          </Text>
        ) : null}
        {outfits.map(outfit => (
          <View key={outfit.id} style={styles.suggestion}>
            <OutfitPickRow
              outfit={outfit}
              isSelected={outfit.id === chosenId}
              isPlannedNow={outfit.id === plannedId}
              isMatch={isMatch(outfit.occasion)}
              onPress={() => onChoose(outfit.id)}
            />
            {outfit.reasoning ? (
              <Text style={styles.note}>{outfit.reasoning}</Text>
            ) : null}
          </View>
        ))}
        {hasPlace ? (
          // MET Norway's licence asks for this credit wherever its forecast is used.
          <Text style={styles.note}>
            Uses the forecast for the event’s place when there is one. Weather
            data from MET Norway.
          </Text>
        ) : null}
      </>
    );
  };

  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        Suggested for this event
      </Text>
      {renderBody()}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    section: {
      gap: spacing.sm,
    },
    suggestion: {
      gap: spacing.xs,
    },
    title: {
      ...typography.label,
      color: colours.textSecondary,
    },
    note: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
  }),
);
