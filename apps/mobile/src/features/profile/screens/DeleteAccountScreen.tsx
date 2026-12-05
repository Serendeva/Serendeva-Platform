import { useRef, useState, type ReactElement } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type TextInputInstance,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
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
import { describeAuthError, useAuth, useDeleteAccount } from '../../auth';

type Props = NativeStackScreenProps<RootStackParamList, 'DeleteAccount'>;

const CONSEQUENCES = [
  'Your account is closed straight away and you are signed out everywhere.',
  'Your wardrobe, avatar, outfits and calendar are erased 30 days later.',
  'Sign in again within those 30 days and nothing is lost.',
] as const;

function sameEmail(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.toLowerCase();
}

/** Closing the account (DESIGN_SYSTEM.md §7.6): say what happens, then ask for the email and the password. */
export function DeleteAccountScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const { user } = useAuth();
  const remove = useDeleteAccount();
  const [typedEmail, setTypedEmail] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<TextInputInstance>(null);

  const email = user?.email ?? '';
  const canDelete =
    email !== '' && sameEmail(typedEmail, email) && password !== '';

  const submit = () => {
    if (!canDelete || remove.isPending) return;
    remove.mutate(password);
  };
  const clearError = () => {
    if (remove.isError) remove.reset();
  };

  return (
    <Screen edges={['top']}>
      <ScreenHeader title="Delete account" onBack={navigation.goBack} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.consequences}>
            {CONSEQUENCES.map(line => (
              <Text key={line} style={styles.line}>
                {line}
              </Text>
            ))}
          </View>

          <Input
            label={`Type ${email} to confirm`}
            value={typedEmail}
            onChangeText={text => {
              setTypedEmail(text);
              clearError();
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            submitBehavior="submit"
          />
          <Input
            ref={passwordRef}
            label="Your password"
            value={password}
            onChangeText={text => {
              setPassword(text);
              clearError();
            }}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />

          {remove.isError ? (
            <Text style={styles.error} accessibilityRole="alert">
              {describeAuthError(remove.error)}
            </Text>
          ) : null}

          <Button
            title="Delete my account"
            variant="danger"
            onPress={submit}
            disabled={!canDelete}
            loading={remove.isPending}
          />
          <Button
            title="Keep my account"
            variant="ghost"
            onPress={navigation.goBack}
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
    consequences: {
      gap: spacing.sm,
      marginBottom: spacing.sm,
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
