import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { isApiError } from '../../../core/api/errors';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Chip,
  EmptyState,
  Input,
  makeStyles,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
} from '../../../design-system';
import { useGarment, useUpdateGarment } from '../hooks/useWardrobe';
import { describeWardrobeError } from '../utils/errors';
import {
  draftOf,
  garmentChanges,
  NAME_MAX,
  nameProblem,
  type GarmentDraft,
} from '../utils/garmentForm';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  STYLES,
  STYLE_LABELS,
} from '../utils/labels';

type Props = NativeStackScreenProps<RootStackParamList, 'EditGarment'>;
type Navigation = Props['navigation'];

/** About one labelled field tall, so the placeholders hold the form's place. */
const FIELD_HEIGHT = 72;
const CHOICES_HEIGHT = 120;

const STYLE_NOTE = 'A style can be changed, not removed.';

/** Changing a garment's name, category and style. Saving sends only what changed. */
export function EditGarmentScreen({ route, navigation }: Props): ReactElement {
  const styles = useStyles();
  const garment = useGarment(route.params.garmentId);
  const header = <ScreenHeader title="Edit item" onBack={navigation.goBack} />;

  if (garment.isPending) {
    return (
      <Screen>
        {header}
        <View
          accessible
          accessibilityLabel="Loading item"
          accessibilityLiveRegion="polite"
          style={styles.content}
        >
          <Skeleton height={FIELD_HEIGHT} radius="md" />
          <Skeleton height={CHOICES_HEIGHT} radius="md" />
          <Skeleton height={CHOICES_HEIGHT} radius="md" />
        </View>
      </Screen>
    );
  }

  if (garment.data === undefined) {
    return (
      <Screen>
        {header}
        <GoneOrFailed
          error={garment.error}
          onRetry={() => void garment.refetch()}
          onLeave={navigation.popToTop}
        />
      </Screen>
    );
  }

  return (
    <EditForm
      header={header}
      navigation={navigation}
      garmentId={garment.data.id}
      saved={draftOf(garment.data)}
      onDone={navigation.goBack}
      onLeave={navigation.popToTop}
    />
  );
}

interface GoneOrFailedProps {
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly onLeave: () => void;
}

/** The page for an item that is no longer there, or could not be loaded (and can be asked again). */
function GoneOrFailed({
  error,
  onRetry,
  onLeave,
}: GoneOrFailedProps): ReactElement {
  const isGone = isApiError(error, 'GARMENT_NOT_FOUND');
  return (
    <EmptyState
      title={isGone ? 'This item is gone' : 'Couldn’t load this item'}
      message={describeWardrobeError(error)}
      actionLabel={isGone ? 'Back to wardrobe' : 'Try again'}
      onAction={isGone ? onLeave : onRetry}
    />
  );
}

interface EditFormProps {
  readonly header: ReactElement;
  readonly navigation: Navigation;
  readonly garmentId: string;
  readonly saved: GarmentDraft;
  readonly onDone: () => void;
  readonly onLeave: () => void;
}

function EditForm({
  header,
  navigation,
  garmentId,
  saved,
  onDone,
  onLeave,
}: EditFormProps): ReactElement {
  const styles = useStyles();
  const update = useUpdateGarment();
  const [draft, setDraft] = useState<GarmentDraft>(saved);
  // A name's mistake is pointed out once the field is left, or on Save.
  const [isNameChecked, setIsNameChecked] = useState(false);
  // Read at tap time: a second tap can land before the first one's pending state is drawn.
  const isSaving = useRef(false);

  const problem = nameProblem(draft, saved);
  const hasChanges = Object.keys(garmentChanges(draft, saved)).length > 0;
  // Set just before leaving on purpose (saved), so that is not mistaken for losing edits.
  const isFinished = useRef(false);
  const isGone = isApiError(update.error, 'GARMENT_NOT_FOUND');

  // Back (the header, the Android button, a swipe) with edits not saved asks before they are lost.
  const shouldAsk = hasChanges && !isGone;
  useEffect(() => {
    if (!shouldAsk) return undefined;
    return navigation.addListener('beforeRemove', event => {
      if (isFinished.current) return;
      event.preventDefault();
      Alert.alert('Discard your changes?', 'What you changed won’t be saved.', [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => navigation.dispatch(event.data.action),
        },
      ]);
    });
  }, [navigation, shouldAsk]);

  const handleEdit = (next: Partial<GarmentDraft>): void => {
    setDraft(current => ({ ...current, ...next }));
    if (update.isError) update.reset();
  };

  // Save is never switched off for a mistake: it says what is wrong instead (DESIGN_SYSTEM.md §6).
  const handleSave = (): void => {
    if (isSaving.current) return;
    if (problem) {
      setIsNameChecked(true);
      return;
    }
    const changes = garmentChanges(draft, saved);
    // Nothing changed: nothing to send.
    if (Object.keys(changes).length === 0) {
      onDone();
      return;
    }
    isSaving.current = true;
    update.mutate(
      { id: garmentId, changes },
      {
        onSuccess: () => {
          isFinished.current = true;
          onDone();
        },
        onSettled: () => {
          isSaving.current = false;
        },
      },
    );
  };

  if (isGone) {
    return (
      <Screen>
        {header}
        <GoneOrFailed
          error={update.error}
          onRetry={update.reset}
          onLeave={onLeave}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Input
            label="Name"
            value={draft.name}
            onChangeText={name => handleEdit({ name })}
            error={isNameChecked ? problem : undefined}
            onBlur={() => setIsNameChecked(true)}
            placeholder="e.g. Blue Oxford Shirt"
            autoCapitalize="words"
            maxLength={NAME_MAX + 1}
            returnKeyType="done"
          />

          <View style={styles.group}>
            <Text style={styles.groupLabel} accessibilityRole="header">
              Category
            </Text>
            <View style={styles.choices}>
              {CATEGORIES.map(option => (
                <Chip
                  key={option}
                  label={CATEGORY_LABELS[option]}
                  selected={draft.category === option}
                  onPress={() => handleEdit({ category: option })}
                />
              ))}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel} accessibilityRole="header">
              Style (optional)
            </Text>
            <View style={styles.choices}>
              {STYLES.map(option => (
                <Chip
                  key={option}
                  label={STYLE_LABELS[option]}
                  selected={draft.style === option}
                  onPress={() => handleEdit({ style: option })}
                />
              ))}
            </View>
            {draft.style !== null ? (
              <Text style={styles.note}>{STYLE_NOTE}</Text>
            ) : null}
          </View>

          {update.isError ? (
            <Text style={styles.error} accessibilityRole="alert">
              {describeWardrobeError(update.error)}
            </Text>
          ) : null}

          <Button
            title="Save changes"
            onPress={handleSave}
            loading={update.isPending}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    content: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      gap: spacing.lg,
    },
    group: {
      gap: spacing.sm,
    },
    groupLabel: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    choices: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    note: {
      ...typography.bodySmall,
      color: colours.textSecondary,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
