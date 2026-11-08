import { useState, type ReactElement } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { describeApiError } from '../../../core/api/errors';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  Input,
  makeStyles,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
} from '../../../design-system';
import { SkinToneSwatches } from '../components/SkinToneSwatches';
import { useAccount } from '../hooks/useAccount';
import { useUpdateProfile } from '../hooks/useUpdateProfile';
import {
  changesFrom,
  nameErrors,
  type ProfileDraft,
} from '../utils/profileForm';

/** About one labelled field tall, so the placeholders hold the form's place. */
const FIELD_HEIGHT = 72;

type Props = NativeStackScreenProps<RootStackParamList, 'EditProfile'>;

const SKIN_TONE_NOTE =
  'Skin tone is used to colour-match your avatar and suggestions.';

/** Changing the name and skin tone. Saving sends only what changed. */
export function EditProfileScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const account = useAccount();
  const header = (
    <ScreenHeader title="Edit profile" onBack={navigation.goBack} />
  );

  if (account.isPending) {
    return (
      <Screen edges={['top']}>
        {header}
        <View
          accessible
          accessibilityLabel="Loading your profile"
          accessibilityLiveRegion="polite"
          style={styles.content}
        >
          <Skeleton height={FIELD_HEIGHT} radius="md" />
          <Skeleton height={FIELD_HEIGHT} radius="md" />
          <Skeleton height={FIELD_HEIGHT} radius="md" />
        </View>
      </Screen>
    );
  }

  if (account.data === undefined) {
    return (
      <Screen edges={['top']}>
        {header}
        <EmptyState
          title="Couldn’t load your profile"
          message={describeApiError(account.error)}
          actionLabel="Try again"
          onAction={() => void account.refetch()}
        />
      </Screen>
    );
  }

  const { firstName, lastName, skinTone } = account.data;
  return (
    <EditForm
      header={header}
      saved={{ firstName, lastName, skinTone }}
      onDone={navigation.goBack}
    />
  );
}

interface EditFormProps {
  readonly header: ReactElement;
  readonly saved: ProfileDraft;
  readonly onDone: () => void;
}

function EditForm({ header, saved, onDone }: EditFormProps): ReactElement {
  const styles = useStyles();
  const update = useUpdateProfile();
  const [draft, setDraft] = useState<ProfileDraft>(saved);
  // A name's mistake is pointed out once the field is left, or on Save for all of them.
  const [shown, setShown] = useState<ReadonlySet<'firstName' | 'lastName'>>(
    new Set(),
  );

  const errors = nameErrors(draft);
  const changes = changesFrom(draft, saved);
  const shownErrors = {
    firstName: shown.has('firstName') ? errors.firstName : undefined,
    lastName: shown.has('lastName') ? errors.lastName : undefined,
  };
  const handleLeave = (field: 'firstName' | 'lastName'): void =>
    setShown(current => new Set(current).add(field));

  const handleEdit = (next: Partial<ProfileDraft>): void => {
    setDraft(current => ({ ...current, ...next }));
    if (update.isError) update.reset();
  };

  // Save is never switched off for a mistake: it says what is wrong instead (DESIGN_SYSTEM.md §6).
  const handleSave = (): void => {
    if (update.isPending) return;
    if (Object.keys(errors).length > 0) {
      setShown(new Set(['firstName', 'lastName']));
      return;
    }
    // Nothing changed: nothing to send.
    if (Object.keys(changes).length === 0) {
      onDone();
      return;
    }
    update.mutate(changes, { onSuccess: onDone });
  };

  return (
    <Screen edges={['top']}>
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
            label="First name"
            value={draft.firstName}
            onChangeText={firstName => handleEdit({ firstName })}
            error={shownErrors.firstName}
            onBlur={() => handleLeave('firstName')}
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            returnKeyType="next"
          />
          <Input
            label="Last name"
            value={draft.lastName}
            onChangeText={lastName => handleEdit({ lastName })}
            error={shownErrors.lastName}
            onBlur={() => handleLeave('lastName')}
            autoCapitalize="words"
            autoComplete="family-name"
            textContentType="familyName"
            returnKeyType="done"
          />

          <View style={styles.tone}>
            <Text style={styles.toneLabel} accessibilityRole="header">
              Skin tone
            </Text>
            <Text style={styles.note}>{SKIN_TONE_NOTE}</Text>
            <SkinToneSwatches
              value={draft.skinTone}
              onChange={skinTone => handleEdit({ skinTone })}
            />
          </View>

          {update.isError ? (
            <Text style={styles.error} accessibilityRole="alert">
              {describeApiError(update.error)}
            </Text>
          ) : null}

          <Button
            title="Save"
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
      gap: spacing.md,
    },
    tone: {
      gap: spacing.sm,
    },
    toneLabel: {
      ...typography.label,
      color: colours.textSecondary,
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
