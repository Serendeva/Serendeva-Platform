import { useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Chip,
  makeStyles,
  Screen,
  ScreenHeader,
  spacing,
} from '../../../../design-system';
import { SavedOutfits } from '../components/SavedOutfits';
import { SuggestedOutfits } from '../components/SuggestedOutfits';

type OutfitsMode = 'suggestions' | 'saved';

const SUBTITLES: Readonly<Record<OutfitsMode, string>> = {
  suggestions: 'Suggested for today',
  saved: 'Outfits you’ve kept',
};

/** The Outfits tab: today's suggestions, and the outfits the person kept. */
export function OutfitsScreen(): ReactElement {
  const styles = useStyles();
  const [mode, setMode] = useState<OutfitsMode>('suggestions');

  return (
    <Screen edges={['top']}>
      <ScreenHeader title="Outfits" subtitle={SUBTITLES[mode]} />
      <View style={styles.modes}>
        <Chip
          label="Suggestions"
          selected={mode === 'suggestions'}
          onPress={() => setMode('suggestions')}
        />
        <Chip
          label="Saved outfits"
          selected={mode === 'saved'}
          onPress={() => setMode('saved')}
        />
      </View>
      <View style={styles.body}>
        {mode === 'suggestions' ? <SuggestedOutfits /> : <SavedOutfits />}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    modes: {
      flexDirection: 'row',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    body: {
      flex: 1,
    },
  }),
);
