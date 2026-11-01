import { useState, type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { PreferencesResponse } from '@serendeva/types';
import { describeApiError } from '../../../core/api/errors';
import {
  Button,
  makeStyles,
  Skeleton,
  typography,
} from '../../../design-system';
import {
  changesFrom,
  draftFrom,
  StylePicker,
  usePreferences,
  useSavePreferences,
  type PreferencesDraft,
} from '../../style-preferences';
import { StepLayout } from './StepLayout';

interface StyleStepProps {
  readonly onNext: () => void;
}

/** About the two sections of the picker, so the placeholders hold their place. */
const PICKER_HEIGHT = 240;

/** Choosing styles and colours; Continue saves what changed, and moving on without choosing saves nothing. */
export function StyleStep({ onNext }: StyleStepProps): ReactElement {
  const styles = useStyles();
  const preferences = usePreferences();

  if (preferences.isPending) {
    return (
      <StepLayout actions={null}>
        <View
          accessible
          accessibilityLabel="Loading your preferences"
          accessibilityLiveRegion="polite"
        >
          <Skeleton height={PICKER_HEIGHT} radius="md" />
        </View>
      </StepLayout>
    );
  }

  if (preferences.data === undefined) {
    // Choosing is optional, so a failed read must not hold anyone here.
    return (
      <StepLayout
        actions={
          <>
            <Button
              title="Try again"
              variant="secondary"
              onPress={() => void preferences.refetch()}
            />
            <Button title="Next" variant="ghost" onPress={onNext} />
          </>
        }
      >
        <Text style={styles.error} accessibilityRole="alert">
          {describeApiError(preferences.error)}
        </Text>
      </StepLayout>
    );
  }

  return <StyleStepForm saved={preferences.data} onNext={onNext} />;
}

interface StyleStepFormProps {
  readonly saved: PreferencesResponse;
  readonly onNext: () => void;
}

function StyleStepForm({ saved, onNext }: StyleStepFormProps): ReactElement {
  const styles = useStyles();
  const save = useSavePreferences();
  const [draft, setDraft] = useState<PreferencesDraft>(draftFrom(saved));

  const handleChange = (next: PreferencesDraft): void => {
    setDraft(next);
    if (save.isError) save.reset();
  };

  const handleContinue = (): void => {
    if (save.isPending) return;
    const changes = changesFrom(draft, saved);
    if (Object.keys(changes).length === 0) {
      onNext();
      return;
    }
    save.mutate(changes, { onSuccess: onNext });
  };

  return (
    <StepLayout
      actions={
        <Button
          title="Continue"
          onPress={handleContinue}
          loading={save.isPending}
        />
      }
    >
      <Text style={styles.intro}>
        Tell us what you like and we’ll shape your daily suggestions around it.
        You can change this any time in Profile.
      </Text>
      <StylePicker draft={draft} onChange={handleChange} />
      {save.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {describeApiError(save.error)}
        </Text>
      ) : null}
    </StepLayout>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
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
