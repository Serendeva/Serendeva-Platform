import { useState, type ReactElement } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../../core/navigation/AuthNavigator';
import { Button, Input } from '../../../design-system';
import { AuthForm } from '../components/AuthForm';
import { AuthLink } from '../components/AuthLink';
import { describeAuthError, useForgotPassword } from '../hooks/useAuth';
import { validateForgotPassword } from '../utils/validation';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

/**
 * Asks for a reset link by email. The API answers the same whether or not the address has an
 * account, so neither does this screen (SECURITY.md §2.4).
 */
export function ForgotPasswordScreen({ navigation }: Props): ReactElement {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const forgot = useForgotPassword();

  const submit = () => {
    if (forgot.isPending) return;
    const result = validateForgotPassword({ email });
    if (!result.ok) {
      setEmailError(result.errors.email);
      return;
    }
    setEmailError(undefined);
    forgot.mutate(result.input, {
      onSuccess: () => setSentTo(result.input.email),
    });
  };

  const backToSignIn = (
    <AuthLink
      prompt="Remembered it?"
      label="Back to sign in"
      onPress={() => navigation.navigate('Login')}
    />
  );

  if (sentTo !== null) {
    return (
      <AuthForm
        title="Check your email."
        subtitle="Open the link on this phone to choose a new password."
        notice={`If there is an account for ${sentTo}, we’ve sent it a link. It works for 30 minutes.`}
        footer={backToSignIn}
      >
        <Button
          title="Send it again"
          variant="secondary"
          onPress={() => setSentTo(null)}
        />
      </AuthForm>
    );
  }

  return (
    <AuthForm
      title="Forgot your password?"
      subtitle="Enter your email and we’ll send you a link to choose a new one."
      error={forgot.isError ? describeAuthError(forgot.error) : null}
      footer={backToSignIn}
    >
      <Input
        label="Email"
        value={email}
        onChangeText={text => {
          setEmail(text);
          if (emailError) setEmailError(undefined);
          if (forgot.isError) forgot.reset();
        }}
        error={emailError}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button
        title="Send reset link"
        onPress={submit}
        loading={forgot.isPending}
      />
    </AuthForm>
  );
}
