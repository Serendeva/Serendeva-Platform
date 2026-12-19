import { useRef, useState, type ReactElement } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  type TextInputInstance,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { PASSWORD_MIN_LENGTH } from '@serendeva/types';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Input,
  makeStyles,
  Screen,
  ScreenHeader,
  spacing,
  typography,
} from '../../../design-system';
import {
  describeChangePasswordError,
  useChangePassword,
  validateChangePassword,
  type ChangePasswordValues,
  type FieldErrors,
} from '../../auth';

type Props = NativeStackScreenProps<RootStackParamList, 'ChangePassword'>;

const INTRO = `Choose a new password of at least ${PASSWORD_MIN_LENGTH} characters. You stay signed in on this phone; your other devices will be asked to sign in again.`;
const DONE =
  'Password changed. Your other devices will be asked to sign in again.';

/**
 * Changing the password while signed in (SECURITY.md §2.4): the current one proves it is the
 * account holder, and the answer is a new session that replaces this phone's.
 */
export function ChangePasswordScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const change = useChangePassword();
  const [values, setValues] = useState<ChangePasswordValues>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<FieldErrors<ChangePasswordValues>>({});
  const newRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const header = (
    <ScreenHeader title="Change password" onBack={navigation.goBack} />
  );

  if (change.isSuccess) {
    return (
      <Screen edges={['top']}>
        {header}
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.line} accessibilityLiveRegion="polite">
            {DONE}
          </Text>
          <Button title="Done" onPress={navigation.goBack} />
        </ScrollView>
      </Screen>
    );
  }

  const handleChange = (field: keyof ChangePasswordValues) => {
    return (text: string): void => {
      setValues(current => ({ ...current, [field]: text }));
      if (errors[field])
        setErrors(current => ({ ...current, [field]: undefined }));
      if (change.isError) change.reset();
    };
  };

  const handleSubmit = (): void => {
    if (change.isPending) return;
    const result = validateChangePassword(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    change.mutate(result.input);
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
          <Text style={styles.line}>{INTRO}</Text>

          <Input
            label="Current password"
            value={values.currentPassword}
            onChangeText={handleChange('currentPassword')}
            error={errors.currentPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="next"
            onSubmitEditing={() => newRef.current?.focus()}
            submitBehavior="submit"
          />
          <Input
            ref={newRef}
            label="New password"
            value={values.newPassword}
            onChangeText={handleChange('newPassword')}
            error={errors.newPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
            submitBehavior="submit"
          />
          <Input
            ref={confirmRef}
            label="Confirm new password"
            value={values.confirmPassword}
            onChangeText={handleChange('confirmPassword')}
            error={errors.confirmPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={handleSubmit}
          />

          {change.isError ? (
            <Text style={styles.error} accessibilityRole="alert">
              {describeChangePasswordError(change.error)}
            </Text>
          ) : null}

          <Button
            title="Change password"
            onPress={handleSubmit}
            loading={change.isPending}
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
    line: {
      ...typography.body,
      color: colours.text,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
