import { useEffect, useRef, type ReactElement } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import { Button } from '../../../design-system';
import { AuthForm } from '../components/AuthForm';
import { describeAuthError, useAuth, useVerifyEmail } from '../hooks/useAuth';
import { leaveEmailLinkScreen } from '../utils/emailLink';
import { isUsableLink } from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'VerifyEmail'>;

/** Where the emailed link lands (`serendeva://verify-email?email=…&token=…`): confirms the address at once. */
export function VerifyEmailScreen({ navigation, route }: Props): ReactElement {
  const { isAuthenticated } = useAuth();
  const { email, token } = route.params ?? {};
  const isUsable = isUsableLink({ email, token });
  const verify = useVerifyEmail();
  const { mutate } = verify;
  // The link is single-use: asking twice (a re-render, a second effect run) would fail the second.
  const hasAsked = useRef(false);

  useEffect(() => {
    if (email === undefined || token === undefined) return;
    if (!isUsableLink({ email, token }) || hasAsked.current) return;
    hasAsked.current = true;
    mutate({ email, token });
  }, [email, token, mutate]);

  const leave = () => leaveEmailLinkScreen(navigation, isAuthenticated);
  const continueButton = <Button title="Continue" onPress={leave} />;

  if (!isUsable) {
    return (
      <AuthForm
        title="This link isn’t complete."
        subtitle="Open the link from the email again."
        footer={null}
      >
        {continueButton}
      </AuthForm>
    );
  }
  if (verify.isSuccess) {
    return (
      <AuthForm
        title="Email confirmed."
        subtitle="Thanks. Your address is verified."
        footer={null}
      >
        {continueButton}
      </AuthForm>
    );
  }
  if (verify.isError) {
    return (
      <AuthForm
        title="We couldn’t confirm it."
        subtitle="The link may be old."
        error={describeAuthError(verify.error)}
        footer={null}
      >
        {continueButton}
      </AuthForm>
    );
  }
  return (
    <AuthForm
      title="Confirming your email…"
      subtitle="One moment."
      footer={null}
    >
      {null}
    </AuthForm>
  );
}
