import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip, colours, spacing, typography } from '../../../design-system';
import {
  MOCK_SCENARIOS,
  mockWardrobeControls,
  type MockScenario,
} from '../api/wardrobe.mock';
import { useRefreshWardrobe } from '../hooks/useWardrobe';

const LABELS: Readonly<Record<MockScenario, string>> = {
  populated: 'With items',
  empty: 'Empty',
  error: 'Error',
  loading: 'Loading',
};

/**
 * Development-only strip for looking at each wardrobe state on a device while the screens
 * run on mock data. Never rendered in a release build (callers gate it on `__DEV__`), and
 * deleted together with the mock when the wardrobe is wired to the API.
 */
export function MockStateSwitcher() {
  const [scenario, setScenario] = useState(mockWardrobeControls.getScenario());
  const refreshWardrobe = useRefreshWardrobe();

  const select = (next: MockScenario) => {
    mockWardrobeControls.setScenario(next);
    setScenario(next);
    void refreshWardrobe();
  };

  return (
    <View style={styles.strip}>
      <Text style={styles.caption}>Mock data · preview a state</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.options}
      >
        {MOCK_SCENARIOS.map(option => (
          <Chip
            key={option}
            label={LABELS[option]}
            selected={option === scenario}
            onPress={() => select(option)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colours.border,
    borderStyle: 'dashed',
  },
  caption: {
    ...typography.caption,
    color: colours.textSecondary,
    paddingHorizontal: spacing.lg,
  },
  options: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
});
