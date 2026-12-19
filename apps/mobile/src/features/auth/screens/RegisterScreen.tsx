import { useRef, useState, type ReactElement } from 'react';
import type { TextInputInstance } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { PASSWORD_MIN_LENGTH } from '@serendeva/types';
import { isApiError } from '../../../core/api/errors';
import type { AuthStackParamList } from '../../../core/navigation/AuthNavigator';
import { Button, Input } from '../../../design-system';
import { AuthForm } from '../components/AuthForm';
import { AuthLink } from '../components/AuthLink';
import { describeAuthError, useRegister } from '../hooks/useAuth';
import {
  validateRegister,
  type FieldErrors,
  type RegisterValues,
} from '../utils/validation';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

const EMPTY: RegisterValues = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  confirmPassword: '',
};

export function RegisterScreen({ navigation }: Props): ReactElement {
  const [values, setValues] = useState<RegisterValues>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors<RegisterValues>>({});
  const lastNameRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);
  const register = useRegister();

  const setField = (field: keyof RegisterValues) => (text: string) => {
    setValues(current => ({ ...current, [field]: text }));
    if (errors[field])
      setErrors(current => ({ ...current, [field]: undefined }));
    if (register.isError) register.reset();
  };

  const submit = () => {
    if (register.isPending) return;
    const result = validateRegister(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    register.mutate(result.input);
  };

  // A taken email is a problem with one field, so it is shown on that field, not as a banner.
  const emailTaken =
    register.isError && isApiError(register.error, 'USER_EMAIL_EXISTS');
  const bannerError =
    register.isError && !emailTaken ? describeAuthError(register.error) : null;

  return (
    <AuthForm
      title="Create your account"
      subtitle="Your wardrobe, styled for every day."
      error={bannerError}
      footer={
        <AuthLink
          prompt="Already have an account?"
          label="Sign in"
          onPress={() => navigation.navigate('Login')}
        />
      }
    >
      <Input
        label="First name"
        value={values.firstName}
        onChangeText={setField('firstName')}
        error={errors.firstName}
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="next"
        onSubmitEditing={() => lastNameRef.current?.focus()}
        submitBehavior="submit"
      />
      <Input
        ref={lastNameRef}
        label="Last name"
        value={values.lastName}
        onChangeText={setField('lastName')}
        error={errors.lastName}
        autoCapitalize="words"
        autoComplete="family-name"
        textContentType="familyName"
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
        submitBehavior="submit"
      />
      <Input
        ref={emailRef}
        label="Email"
        value={values.email}
        onChangeText={setField('email')}
        error={emailTaken ? describeAuthError(register.error) : errors.email}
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
        value={values.password}
        onChangeText={setField('password')}
        error={errors.password}
        placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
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
        label="Confirm password"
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
        title="Create account"
        onPress={submit}
        loading={register.isPending}
      />
    </AuthForm>
  );
}
