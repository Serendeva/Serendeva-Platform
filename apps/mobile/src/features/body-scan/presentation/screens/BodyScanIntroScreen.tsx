import type { ReactElement } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  makeStyles,
  radii,
  Screen,
  spacing,
  typography,
} from '../../../../design-system';

import { useBodyDataConsent } from '../hooks/useBodyDataConsent';

type Props = NativeStackScreenProps<RootStackParamList, 'BodyScanIntro'>;

const TIPS = [
  'Stand straight, arms slightly away from your body.',
  'Wear fitted clothes so your shape is clear.',
  'Fit your whole body in the frame, head to feet.',
  'Use a plain background and good light.',
];

export function BodyScanIntroScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const consent = useBodyDataConsent();

  // The one gate in front of the camera. Anything but a known "allowed" (not allowed, not
  // known, check failed) asks; granting again is harmless, so asking too often costs nothing.
  const start = () => {
    if (consent.data === true) navigation.navigate('BodyScanCamera');
    else navigation.navigate('BodyDataConsent', { resume: 'BodyScanCamera' });
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Create your avatar
        </Text>
        <Text style={styles.body}>
          Séréndeva builds a 3D avatar with your proportions from a photo of you
          facing the camera, and optionally one from the side. It’s what you’ll
          try clothes on.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>For the best result</Text>
          {TIPS.map(tip => (
            <Text key={tip} style={styles.tip}>
              • {tip}
            </Text>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Your photos stay private</Text>
          <Text style={styles.tip}>
            They’re used only to build your avatar. They’re deleted from your
            phone as soon as they’re sent, and our servers keep them only until
            your avatar is made — 24 hours at most. They’re never shared.
          </Text>
        </View>

        <Button title="Start" onPress={start} loading={consent.isPending} />
        <Button
          title="Use my measurements instead"
          variant="secondary"
          onPress={() => navigation.navigate('AvatarMeasurements')}
        />
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: {
      padding: spacing.lg,
      gap: spacing.lg,
    },
    title: {
      ...typography.h2,
      color: colours.text,
    },
    body: {
      ...typography.body,
      color: colours.textSecondary,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colours.border,
      backgroundColor: colours.surface,
    },
    cardTitle: {
      ...typography.body,
      fontWeight: '600',
      color: colours.text,
    },
    tip: {
      ...typography.body,
      color: colours.textSecondary,
    },
  }),
);
