import { useState, type ReactElement } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  EmptyState,
  makeStyles,
  Screen,
  ScreenHeader,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
import { BarList } from '../components/insights/BarList';
import {
  GarmentShelf,
  type ShelfItem,
} from '../components/insights/GarmentShelf';
import { InsightStatRow } from '../components/insights/InsightStatRow';
import { InsightsSkeleton } from '../components/insights/InsightsSkeleton';
import { useWardrobeAnalysis } from '../hooks/useWardrobe';
import type { Garment, WardrobeAnalysis } from '../types';
import { describeWardrobeError } from '../utils/errors';
import {
  categoryBars,
  insightsView,
  notWornLines,
  preparingNote,
  styleBars,
} from '../utils/insights';
import { formatDate, wearSummary } from '../utils/labels';

const forgottenItem = (garment: Garment): ShelfItem => ({
  garment,
  caption: garment.lastWornAt
    ? `Last worn ${formatDate(garment.lastWornAt)}`
    : 'Never worn',
});

const mostWornItem = (garment: Garment): ShelfItem => ({
  garment,
  caption: wearSummary(garment.wearCount),
});

/** How the wardrobe is used: what is owned, what is worn, what is forgotten, and the mix. */
export function InsightsScreen(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insights = useWardrobeAnalysis();
  const [isPulling, setIsPulling] = useState(false);

  const openGarment = (garment: Garment): void =>
    navigation.navigate('GarmentDetail', { garmentId: garment.id });

  const refresh = async (): Promise<void> => {
    setIsPulling(true);
    await insights.refetch();
    setIsPulling(false);
  };

  const renderFigures = (analysis: WardrobeAnalysis): ReactElement => {
    const lines = notWornLines(analysis);
    const note = preparingNote(analysis);
    return (
      <>
        {insights.isError ? (
          <Text style={styles.note} accessibilityRole="alert">
            Showing what we last saw.
          </Text>
        ) : null}

        <InsightStatRow analysis={analysis} />

        {analysis.forgotten.length > 0 ? (
          <GarmentShelf
            title="Not worn lately"
            summary={lines}
            items={analysis.forgotten.map(forgottenItem)}
            testID="shelf-forgotten"
            onOpen={openGarment}
          />
        ) : null}

        {analysis.mostWorn.length > 0 ? (
          <GarmentShelf
            title="Most worn"
            items={analysis.mostWorn.map(mostWornItem)}
            testID="shelf-most-worn"
            onOpen={openGarment}
          />
        ) : (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">
              Most worn
            </Text>
            <Text style={styles.line}>
              Nothing worn yet. Mark an outfit as worn and it will appear here.
            </Text>
          </View>
        )}

        <BarList
          title="By category"
          rows={categoryBars(analysis.byCategory)}
          testID="bars-category"
        />
        <BarList
          title="By style"
          rows={styleBars(analysis.byStyle)}
          testID="bars-style"
        />

        {note ? <Text style={styles.note}>{note}</Text> : null}
      </>
    );
  };

  /** Everything but the skeleton can be pulled down to read again, whatever it shows. */
  const refreshable = (
    content: ReactElement,
    contentStyle: object,
  ): ReactElement => (
    <ScrollView
      testID="insights-scroll"
      contentContainerStyle={contentStyle}
      refreshControl={
        <RefreshControl
          refreshing={isPulling}
          onRefresh={() => void refresh()}
          tintColor={colours.primary}
        />
      }
    >
      {content}
    </ScrollView>
  );

  const renderBody = (): ReactElement => {
    const analysis = insights.data;
    if (analysis === undefined) {
      if (insights.isPending || insights.isFetching) {
        return <InsightsSkeleton />;
      }
      return refreshable(
        <EmptyState
          title="Couldn’t load your insights"
          message={describeWardrobeError(insights.error)}
          actionLabel="Try again"
          onAction={() => void insights.refetch()}
        />,
        styles.fill,
      );
    }

    switch (insightsView(analysis)) {
      case 'empty':
        return refreshable(
          <EmptyState
            title="Nothing to show yet"
            message="Add a few pieces and we’ll show how you wear them."
            actionLabel="Add garment"
            onAction={() => navigation.navigate('AddClothing')}
          />,
          styles.fill,
        );
      case 'preparing':
        return refreshable(
          <EmptyState
            title="Your pieces are still being prepared"
            message="Insights appear once at least one is ready."
          />,
          styles.fill,
        );
      case 'ready':
        return refreshable(renderFigures(analysis), styles.page);
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title="Insights"
        subtitle="How you use your wardrobe"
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
    fill: {
      flexGrow: 1,
    },
    page: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xl,
      gap: spacing.lg,
    },
    section: {
      gap: spacing.sm,
    },
    sectionTitle: {
      ...typography.label,
      color: colours.textSecondary,
    },
    line: {
      ...typography.body,
      color: colours.text,
    },
    note: {
      ...typography.caption,
      color: colours.textSecondary,
    },
  }),
);
