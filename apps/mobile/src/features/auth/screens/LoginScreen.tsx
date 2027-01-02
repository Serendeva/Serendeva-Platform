import { useRef, useState, type ReactElement } from 'react';
import type { TextInputInstance } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../../core/navigation/AuthNavigator';
import { Button, Input } from '../../../design-system';
import { AuthForm } from '../components/AuthForm';
import { AuthLink } from '../components/AuthLink';
import {
  describeAuthError,
  useAccountDeletionNotice,
  useLogin,
} from '../hooks/useAuth';
import { describePurgeDate } from '../utils/deletion';
import {
  validateLogin,
  type FieldErrors,
  type LoginValues,
} from '../utils/validation';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props): ReactElement {
  const [values, setValues] = useState<LoginValues>({
    email: '',
    password: '',
  });
  const [errors, setErrors] = useState<FieldErrors<LoginValues>>({});
  const passwordRef = useRef<TextInputInstance>(null);
  const login = useLogin();
  const purgeAt = useAccountDeletionNotice();

  const setField = (field: keyof LoginValues) => (text: string) => {
    setValues(current => ({ ...current, [field]: text }));
    // Editing a field withdraws the complaint about it, and about the last attempt.
    if (errors[field])
      setErrors(current => ({ ...current, [field]: undefined }));
    if (login.isError) login.reset();
  };

  const submit = () => {
    if (login.isPending) return;
    const result = validateLogin(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    login.mutate(result.input);
  };

  return (
    <AuthForm
      title="Welcome back."
      subtitle="Sign in to your wardrobe, avatar and outfit suggestions."
      notice={
        purgeAt
          ? `Your account is closed and will be erased on ${describePurgeDate(purgeAt)}. Sign in before then to keep it.`
          : null
      }
      error={login.isError ? describeAuthError(login.error) : null}
      footer={
        <AuthLink
          prompt="New to Séréndeva?"
          label="Create account"
          onPress={() => navigation.navigate('Register')}
        />
      }
    >
      <Input
        label="Email"
        testID="sign-in-email"
        value={values.email}
        onChangeText={setField('email')}
        error={errors.email}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
      />
      <Input
        ref={passwordRef}
        label="Password"
        testID="sign-in-password"
        value={values.password}
        onChangeText={setField('password')}
        error={errors.password}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button title="Sign in" onPress={submit} loading={login.isPending} />
      <Button
        title="Forgot your password?"
        variant="ghost"
        onPress={() => navigation.navigate('ForgotPassword')}
      />
    </AuthForm>
  );
}
