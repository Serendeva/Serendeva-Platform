import { useRef, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Camera from 'lucide-react-native/icons/camera';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Trash from 'lucide-react-native/icons/trash';
import { describeApiError } from '../../../../core/api/errors';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  Eyebrow,
  PrivacyNote,
  Screen,
  colours,
  spacing,
  typography,
} from '../../../../design-system';
import { ConsentPoint } from '../components/ConsentPoint';
import { useGrantBodyDataConsent } from '../hooks/useBodyDataConsent';

type Props = NativeStackScreenProps<RootStackParamList, 'BodyDataConsent'>;

const COPY = {
  eyebrow: 'Your avatar',
  title: 'Before we build your avatar',
  intro:
    'To make an avatar with your proportions, Séréndeva needs to use photos and measurements of your body. This is what that means.',
  points: [
    {
      icon: Camera,
      title: 'Photos of you',
      description:
        'You take one or two full-length photos. We use them only to work out your proportions.',
    },
    {
      icon: Trash,
      title: 'Deleted straight after',
      description:
        'Photos are deleted from your phone as soon as they are sent, and from our servers once your avatar is made, within 24 hours at most.',
    },
    {
      icon: ShieldCheck,
      title: 'Only you can see it',
      description:
        'Your measurements stay in your account. They are never shown to brands or shared.',
    },
  ],
  privacy: 'We ask so clothes can be tried on at your real proportions.',
  allow: 'Allow and continue',
  notNow: 'Not now',
  revoke: 'You can withdraw this any time in Profile.',
} as const;

/** From this text scale up, the buttons scroll with the text so none of it is out of reach. */
const LARGE_TEXT_SCALE = 1.5;

/**
 * Asks for consent to use body data (DESIGN_SYSTEM.md §7.3). "Allow and continue" records it
 * and carries on to where the person was headed; "Not now" just goes back, sending nothing.
 */
export function BodyDataConsentScreen({ navigation, route }: Props) {
  const { resume } = route.params;
  const grant = useGrantBodyDataConsent();
  const { fontScale } = useWindowDimensions();
  // A second tap before the first has re-rendered the button as busy must not send a second request.
  const sending = useRef(false);

  const allow = () => {
    if (sending.current || grant.isPending) return;
    sending.current = true;
    grant.mutate(undefined, {
      onSuccess: () => {
        // Replacing keeps one camera in the stack: back from it lands on the intro.
        if (resume === 'BodyScanCamera') navigation.replace('BodyScanCamera');
        else navigation.goBack();
      },
      onSettled: () => {
        sending.current = false;
      },
    });
  };

  const footer = (
    <>
      {grant.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {describeApiError(grant.error)}
        </Text>
      ) : null}
      <Button title={COPY.allow} onPress={allow} loading={grant.isPending} />
      <Button
        title={COPY.notNow}
        variant="ghost"
        onPress={() => navigation.goBack()}
      />
    </>
  );
  const largeText = fontScale >= LARGE_TEXT_SCALE;

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView
        testID="consent-scroll"
        contentContainerStyle={styles.content}
      >
        <Eyebrow>{COPY.eyebrow}</Eyebrow>
        <Text style={styles.title} accessibilityRole="header">
          {COPY.title}
        </Text>
        <Text style={styles.intro}>{COPY.intro}</Text>
        <View style={styles.points}>
          {COPY.points.map(point => (
            <ConsentPoint key={point.title} {...point} />
          ))}
        </View>
        <PrivacyNote>{COPY.privacy}</PrivacyNote>
        <Text style={styles.caption}>{COPY.revoke}</Text>
        {largeText ? <Footer>{footer}</Footer> : null}
      </ScrollView>
      {largeText ? null : <Footer sticky>{footer}</Footer>}
    </Screen>
  );
}

function Footer({
  children,
  sticky = false,
}: {
  readonly children: ReactNode;
  readonly sticky?: boolean;
}) {
  return (
    <View style={[styles.footer, sticky && styles.stickyFooter]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: {
    ...typography.h1,
    color: colours.text,
  },
  intro: {
    ...typography.body,
    color: colours.textSecondary,
  },
  points: {
    gap: spacing.lg,
    marginVertical: spacing.sm,
  },
  caption: {
    ...typography.caption,
    color: colours.textSecondary,
  },
  footer: {
    gap: spacing.sm,
  },
  stickyFooter: {
    padding: spacing.lg,
    backgroundColor: colours.backgroundTranslucent,
    borderTopWidth: 1,
    borderTopColor: colours.border,
  },
  error: {
    ...typography.caption,
    color: colours.error,
  },
});
