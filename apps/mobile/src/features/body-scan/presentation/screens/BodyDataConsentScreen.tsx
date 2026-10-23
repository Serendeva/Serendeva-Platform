import { useRef, type ReactNode, type ReactElement } from 'react';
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
  makeStyles,
  PrivacyNote,
  Screen,
  spacing,
  typography,
} from '../../../../design-system';
import { ConsentPoint } from '../components/ConsentPoint';
import { useGrantBodyDataConsent } from '../hooks/useBodyDataConsent';

type Props = NativeStackScreenProps<RootStackParamList, 'BodyDataConsent'>;

const COPY = {
  eyebrow: 'Your avatar',
  title: 'Before we build your avatar',
  // Copy is the Figma frame's, except "two" photos: the API takes a front and a side photo.
  intro:
    'To size clothes on you, Séréndeva needs your measurements or a few photos. Here is exactly how that data is handled.',
  points: [
    {
      icon: Camera,
      title: 'What we collect',
      description: 'Up to two full-body photos, or measurements you type in.',
    },
    {
      icon: Trash,
      title: 'Photos are temporary',
      description: 'Used once to build the avatar, then deleted automatically.',
    },
    {
      icon: ShieldCheck,
      title: 'Only you can see it',
      description: 'Brands never receive your photos or measurements.',
    },
  ],
  privacy:
    'Your photos are used once to build your avatar, then deleted. Vendors never see your measurements.',
  allow: 'Allow and continue',
  notNow: 'Not now',
  revoke:
    'You can withdraw consent any time in Profile. Your wardrobe works without an avatar.',
} as const;

/** From this text scale up, the buttons scroll with the text so none of it is out of reach. */
const LARGE_TEXT_SCALE = 1.5;

/**
 * Asks for consent to use body data (DESIGN_SYSTEM.md §7.3). "Allow and continue" records it
 * and carries on to where the person was headed; "Not now" just goes back, sending nothing.
 */
export function BodyDataConsentScreen({
  navigation,
  route,
}: Props): ReactElement {
  const styles = useStyles();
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
        // Replacing keeps one copy of the next screen in the stack: back from it lands where the
        // person was before (the intro, or Profile). Profile itself is already underneath.
        if (resume === 'Profile') navigation.goBack();
        else navigation.replace(resume);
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
  const styles = useStyles();
  return (
    <View style={[styles.footer, sticky && styles.stickyFooter]}>
      {children}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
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
  }),
);
