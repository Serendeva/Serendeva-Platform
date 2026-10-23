import { useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PreferencesResponse } from '@serendeva/types';
import { describeApiError } from '../../../core/api/errors';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  makeStyles,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
} from '../../../design-system';
import { StylePicker } from '../components/StylePicker';
import { usePreferences, useSavePreferences } from '../hooks/usePreferences';
import {
  changesFrom,
  draftFrom,
  type PreferencesDraft,
} from '../utils/preferencesDraft';

type Props = NativeStackScreenProps<RootStackParamList, 'StylePreferences'>;

/** About a heading, a line and a row of chips, so the placeholders hold the form's place. */
const SECTION_HEIGHT = 120;

/** Choosing styles to like and colours to avoid. Saving sends only the list that changed. */
export function StylePreferencesScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const preferences = usePreferences();
  const header = (
    <ScreenHeader title="Style preferences" onBack={navigation.goBack} />
  );

  if (preferences.isPending) {
    return (
      <Screen edges={['top']}>
        {header}
        <View
          accessible
          accessibilityLabel="Loading your preferences"
          accessibilityLiveRegion="polite"
          style={styles.content}
        >
          <Skeleton height={SECTION_HEIGHT} radius="md" />
          <Skeleton height={SECTION_HEIGHT} radius="md" />
        </View>
      </Screen>
    );
  }

  if (preferences.data === undefined) {
    return (
      <Screen edges={['top']}>
        {header}
        <EmptyState
          title="Couldn’t load your preferences"
          message={describeApiError(preferences.error)}
          actionLabel="Try again"
          onAction={() => void preferences.refetch()}
        />
      </Screen>
    );
  }

  return (
    <PreferencesForm
      header={header}
      saved={preferences.data}
      onDone={navigation.goBack}
    />
  );
}

interface PreferencesFormProps {
  readonly header: ReactElement;
  readonly saved: PreferencesResponse;
  readonly onDone: () => void;
}

function PreferencesForm({
  header,
  saved,
  onDone,
}: PreferencesFormProps): ReactElement {
  const styles = useStyles();
  const save = useSavePreferences();
  const [draft, setDraft] = useState<PreferencesDraft>(draftFrom(saved));

  const handleChange = (next: PreferencesDraft): void => {
    setDraft(next);
    if (save.isError) save.reset();
  };

  // Save is never switched off: with nothing changed it just closes (DESIGN_SYSTEM.md §6).
  const handleSave = (): void => {
    if (save.isPending) return;
    const changes = changesFrom(draft, saved);
    if (Object.keys(changes).length === 0) {
      onDone();
      return;
    }
    save.mutate(changes, { onSuccess: onDone });
  };

  return (
    <Screen edges={['top']}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Tell us what you like and we’ll shape your daily suggestions around
          it.
        </Text>
        <StylePicker draft={draft} onChange={handleChange} />
        {save.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeApiError(save.error)}
          </Text>
        ) : null}
        <Button title="Save" onPress={handleSave} loading={save.isPending} />
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: {
      padding: spacing.lg,
      gap: spacing.lg,
    },
    intro: {
      ...typography.body,
      color: colours.textSecondary,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
