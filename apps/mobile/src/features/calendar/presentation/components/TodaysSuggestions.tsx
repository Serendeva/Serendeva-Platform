import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Button,
  JobStatus,
  makeStyles,
  spacing,
  typography,
} from '../../../../design-system';
import { describeOutfitError, useDailyOutfits } from '../../../outfits';
import { OutfitPickRow, OutfitPickRowSkeleton } from './OutfitPickRow';

interface TodaysSuggestionsProps {
  readonly chosenId: string | null;
  /** The outfit planned for the day now, tagged "planned now". */
  readonly plannedId: string | null;
  /** Outfits already listed as kept, so none is listed twice. */
  readonly exclude: ReadonlySet<string>;
  readonly onChoose: (outfitId: string) => void;
}

/**
 * Today's suggestions, to plan one as they are. Mounted only for today, so planning another day
 * never asks for them (asking can start a run, which counts against the daily limit).
 */
export function TodaysSuggestions({
  chosenId,
  plannedId,
  exclude,
  onChoose,
}: TodaysSuggestionsProps): ReactElement | null {
  const styles = useStyles();
  const daily = useDailyOutfits();

  const title = (
    <Text style={styles.title} accessibilityRole="header">
      Today’s suggestions
    </Text>
  );
  if (daily.isPending) {
    return (
      <View style={styles.section}>
        {title}
        <OutfitPickRowSkeleton />
      </View>
    );
  }
  // Kept outfits still work when the suggestions do not: say so, offer a retry and go on.
  if (daily.data === undefined) {
    return (
      <View style={styles.section}>
        {title}
        <Text style={styles.note} accessibilityRole="alert">
          {describeOutfitError(daily.error)}
        </Text>
        <Button
          title="Try again"
          accessibilityLabel="Try suggestions again"
          variant="secondary"
          size="sm"
          loading={daily.isFetching}
          onPress={() => void daily.refetch()}
        />
      </View>
    );
  }
  if (daily.data.status === 'generating') {
    return (
      <View style={styles.section}>
        {title}
        <JobStatus
          state="processing"
          title="Today’s looks"
          message="Choosing from your wardrobe. This can take a minute."
          action={{ label: 'Check again', onPress: () => void daily.refetch() }}
        />
      </View>
    );
  }
  const outfits = daily.data.outfits.filter(outfit => !exclude.has(outfit.id));
  if (outfits.length === 0) return null;
  return (
    <View style={styles.section}>
      {title}
      {outfits.map(outfit => (
        <OutfitPickRow
          key={outfit.id}
          outfit={outfit}
          isSelected={outfit.id === chosenId}
          isPlannedNow={outfit.id === plannedId}
          isMatch={false}
          onPress={() => onChoose(outfit.id)}
        />
      ))}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    section: {
      gap: spacing.sm,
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
