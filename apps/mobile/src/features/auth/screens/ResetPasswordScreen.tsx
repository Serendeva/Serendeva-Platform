import { useRef, useState, type ReactElement } from 'react';
import type { TextInputInstance } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import { Button, Input } from '../../../design-system';
import { AuthForm } from '../components/AuthForm';
import { describeAuthError, useAuth, useResetPassword } from '../hooks/useAuth';
import { leaveEmailLinkScreen } from '../utils/emailLink';
import {
  isUsableLink,
  validateNewPassword,
  type FieldErrors,
  type NewPasswordValues,
} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'ResetPassword'>;

/**
 * Where the emailed link lands (`serendeva://reset-password?email=…&token=…`): choose a new
 * password. Resetting ends every session, so the person signs in again afterwards.
 */
export function ResetPasswordScreen({
  navigation,
  route,
}: Props): ReactElement {
  const { isAuthenticated } = useAuth();
  const link = route.params ?? {};
  const [values, setValues] = useState<NewPasswordValues>({
    newPassword: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<FieldErrors<NewPasswordValues>>({});
  const [isDone, setIsDone] = useState(false);
  const confirmRef = useRef<TextInputInstance>(null);
  const reset = useResetPassword();

  const leave = () => leaveEmailLinkScreen(navigation, isAuthenticated);

  if (!isUsableLink(link)) {
    return (
      <AuthForm
        title="This link isn’t complete."
        subtitle="Open the link from the email again, or ask for a new one."
        footer={null}
      >
        <Button title="Continue" onPress={leave} />
      </AuthForm>
    );
  }

  if (isDone) {
    return (
      <AuthForm
        title="Password changed."
        subtitle={
          isAuthenticated
            ? 'You’ll be asked to sign in again on your devices.'
            : 'Sign in with your new password.'
        }
        footer={null}
      >
        <Button title={isAuthenticated ? 'Done' : 'Sign in'} onPress={leave} />
      </AuthForm>
    );
  }

  const setField = (field: keyof NewPasswordValues) => (text: string) => {
    setValues(current => ({ ...current, [field]: text }));
    if (errors[field])
      setErrors(current => ({ ...current, [field]: undefined }));
    if (reset.isError) reset.reset();
  };

  const submit = () => {
    if (reset.isPending) return;
    const result = validateNewPassword(values, link);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    reset.mutate(result.input, { onSuccess: () => setIsDone(true) });
  };

  return (
    <AuthForm
      title="Choose a new password."
      subtitle={`For ${link.email}.`}
      error={reset.isError ? describeAuthError(reset.error) : null}
      footer={null}
    >
      <Input
        label="New password"
        value={values.newPassword}
        onChangeText={setField('newPassword')}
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
        onChangeText={setField('confirmPassword')}
        error={errors.confirmPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button
        title="Change password"
        onPress={submit}
        loading={reset.isPending}
      />
    </AuthForm>
  );
}
