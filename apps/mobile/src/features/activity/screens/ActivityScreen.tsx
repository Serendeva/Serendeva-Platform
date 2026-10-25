import { useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { JobResponse } from '@serendeva/types';
import { describeApiError } from '../../../core/api/errors';
import { openRoute } from '../../../core/capabilities/notifications/handlers';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  JobStatus,
  makeStyles,
  Screen,
  ScreenHeader,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
import { useRefreshTodaysOutfits } from '../../outfits';
import { ActivityRow } from '../components/ActivityRow';
import { ActivitySkeleton } from '../components/ActivitySkeleton';
import {
  useActiveJobs,
  useJobHistory,
  useRefreshHistoryWhenJobsEnd,
} from '../hooks/useJobs';
import { jobLabel, workingSentence } from '../utils/activityCopy';
import { destinationFor, retryFor } from '../utils/retry';
import { splitJobs } from '../utils/splitJobs';

export function ActivityScreen(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const active = useActiveJobs();
  const history = useJobHistory();
  useRefreshHistoryWhenJobsEnd(active.data?.jobs);
  const refreshSuggestions = useRefreshTodaysOutfits();
  // The words are worked out as of the last read, which moves on with every poll (while a job is
  // going the screen reads every few seconds): that is when one can turn into "taking longer than usual".
  const now = Math.max(active.dataUpdatedAt, history.dataUpdatedAt);
  const [isPulling, setIsPulling] = useState(false);

  const { inProgress, earlier } = splitJobs(
    active.data?.jobs ?? [],
    history.data?.pages.flatMap(page => page.items) ?? [],
  );
  // Everything on screen, for the check that a later job made a failed one good.
  const loaded: readonly JobResponse[] = [...inProgress, ...earlier];

  const refresh = async (): Promise<void> => {
    setIsPulling(true);
    await Promise.all([active.refetch(), history.refetch()]);
    setIsPulling(false);
  };

  const renderBody = (): ReactElement => {
    // Only when there is nothing to show: a failed refresh keeps what was already read, and
    // jobs in progress are worth showing even when the history did not load.
    if (
      history.data === undefined &&
      history.isError &&
      inProgress.length === 0
    ) {
      return (
        <EmptyState
          title="Couldn’t load your activity"
          message={describeApiError(history.error)}
          actionLabel="Try again"
          onAction={() => void refresh()}
        />
      );
    }
    if (history.isPending || active.isPending) return <ActivitySkeleton />;

    if (inProgress.length === 0 && earlier.length === 0) {
      return (
        <EmptyState
          title="Nothing here yet"
          message="Photos you add and avatars you make show up here while we work on them."
          actionLabel="Add garment"
          onAction={() => navigation.navigate('AddClothing')}
        />
      );
    }

    // What came from an older read: a refresh that failed, but not a next page that did.
    const isShowingOldData =
      active.isError || (history.isError && !history.isFetchNextPageError);

    return (
      <FlatList
        testID="activity-list"
        data={earlier}
        keyExtractor={job => job.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.sections}>
            {isShowingOldData ? (
              <Text style={styles.stale} accessibilityRole="alert">
                Showing what we last saw. Pull to refresh.
              </Text>
            ) : null}
            {inProgress.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  In progress
                </Text>
                {inProgress.map(job => (
                  <JobStatus
                    key={job.id}
                    state={job.status === 'QUEUED' ? 'queued' : 'processing'}
                    title={jobLabel(job.type)}
                    message={workingSentence(job, now)}
                  />
                ))}
              </View>
            ) : null}
            {earlier.length > 0 ? (
              <Text style={styles.sectionTitle} accessibilityRole="header">
                Earlier
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const destination = destinationFor(item);
          const retry = retryFor(item, loaded, now);
          return (
            <ActivityRow
              job={item}
              now={now}
              canOpen={destination !== null}
              canRetry={retry !== null}
              onOpen={() => destination && openRoute(destination)}
              onRetry={() => {
                if (!retry) return;
                if (retry.refreshesSuggestions) refreshSuggestions();
                openRoute(retry.destination);
              }}
            />
          );
        }}
        // Load the next page a screen-height before the end, so scrolling rarely waits.
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (history.hasNextPage && !history.isFetchingNextPage) {
            void history.fetchNextPage();
          }
        }}
        ListFooterComponent={
          history.isFetchingNextPage ? (
            <ActivityIndicator
              color={colours.primary}
              accessibilityLabel="Loading more"
              style={styles.footer}
            />
          ) : history.isFetchNextPageError ? (
            <View style={styles.footer}>
              <Button
                title="Couldn’t load more — try again"
                variant="secondary"
                size="sm"
                onPress={() => void history.fetchNextPage()}
              />
            </View>
          ) : null
        }
        refreshControl={
          <RefreshControl
            refreshing={isPulling}
            onRefresh={() => void refresh()}
            tintColor={colours.primary}
          />
        }
      />
    );
  };

  return (
    <Screen>
      <ScreenHeader
        title="Activity"
        subtitle="What we’re working on"
        onBack={navigation.goBack}
      />
      <View style={styles.body}>{renderBody()}</View>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    body: {
      flex: 1,
    },
    list: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xl,
    },
    sections: {
      gap: spacing.md,
      paddingBottom: spacing.sm,
    },
    section: {
      gap: spacing.sm,
    },
    sectionTitle: {
      ...typography.label,
      color: colours.textSecondary,
    },
    stale: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    footer: {
      paddingVertical: spacing.lg,
    },
  }),
);
