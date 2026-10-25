import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { makeStyles, spacing, Stat } from '../../../../design-system';
import type { WardrobeAnalysis } from '../../types';

interface InsightStatRowProps {
  readonly analysis: Pick<
    WardrobeAnalysis,
    'totalCount' | 'favoriteCount' | 'wornLast30Days' | 'readyCount'
  >;
}

/** The three figures at the top: how much there is, what is loved, and what was worn lately. */
export function InsightStatRow({
  analysis,
}: InsightStatRowProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Stat label="Pieces" value={String(analysis.totalCount)} />
      <Stat label="Favourites" value={String(analysis.favoriteCount)} />
      <Stat
        label="Worn in 30 days"
        value={String(analysis.wornLast30Days)}
        detail={`of ${analysis.readyCount}`}
      />
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
  }),
);
