import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { isApiError } from '../../../../core/api/errors';
import {
  discardLocalFile,
  PhotoError,
  pickPhoto,
  type PhotoSource,
  type PreparedPhoto,
} from '../../../../core/capabilities/images/photoCapture';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  makeStyles,
  radii,
  Screen,
  spacing,
  typography,
} from '../../../../design-system';
import { useCreateAvatar } from '../hooks/useAvatar';
import { describeAvatarError } from '../utils/avatarErrors';

type Props = NativeStackScreenProps<RootStackParamList, 'BodyScanCamera'>;

type Slot = 'front' | 'side';

const SLOTS: readonly {
  readonly slot: Slot;
  readonly title: string;
  readonly hint: string;
}[] = [
  {
    slot: 'front',
    title: 'Front',
    hint: 'Facing the camera, whole body in frame.',
  },
  {
    slot: 'side',
    title: 'Side (optional)',
    hint: 'Turned 90°, whole body in frame.',
  },
];

export function BodyScanCameraScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const [photos, setPhotos] = useState<Partial<Record<Slot, PreparedPhoto>>>(
    {},
  );
  const [problem, setProblem] = useState<{ slot: Slot; error: unknown } | null>(
    null,
  );
  const [busySlot, setBusySlot] = useState<Slot | null>(null);
  const createAvatar = useCreateAvatar();

  // Body photos must not outlive this screen. Whatever was taken but not uploaded is deleted
  // when the person leaves; uploaded ones are deleted by the upload itself.
  const held = useRef(photos);
  useEffect(() => {
    held.current = photos;
  }, [photos]);
  useEffect(
    () => () => {
      for (const photo of Object.values(held.current))
        discardLocalFile(photo.uri);
    },
    [],
  );

  const choose = async (slot: Slot, source: PhotoSource) => {
    setProblem(null);
    setBusySlot(slot);
    try {
      const picked = await pickPhoto(source);
      if (picked) {
        const previous = photos[slot];
        if (previous) discardLocalFile(previous.uri);
        setPhotos(current => ({ ...current, [slot]: picked }));
      }
    } catch (error) {
      setProblem({ slot, error });
    } finally {
      setBusySlot(null);
    }
  };

  const submit = () => {
    const { front, side } = photos;
    if (!front || createAvatar.isPending) return;
    createAvatar.mutate(
      { front, side },
      {
        onSuccess: () => {
          setPhotos({}); // already deleted by the upload
          navigation.popToTop();
          navigation.navigate('BodyScanResult');
        },
        // On failure the photos are gone too (they never outlive an upload attempt), so the
        // person retakes them.
        onError: () => setPhotos({}),
      },
    );
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {SLOTS.map(({ slot, title, hint }) => {
          const photo = photos[slot];
          const slotProblem = problem?.slot === slot ? problem.error : null;
          const busy = busySlot !== null || createAvatar.isPending;
          return (
            <View key={slot} style={styles.slot}>
              <Text style={styles.slotTitle}>{title}</Text>
              {photo ? (
                <Image
                  source={{ uri: photo.uri }}
                  style={styles.preview}
                  resizeMode="cover"
                  accessibilityLabel={`${title} photo`}
                />
              ) : (
                <Text style={styles.hint}>{hint}</Text>
              )}
              <View style={styles.actions}>
                <View style={styles.flex}>
                  <Button
                    title={photo ? 'Retake' : 'Take photo'}
                    accessibilityLabel={`${photo ? 'Retake' : 'Take'} ${slot} photo`}
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onPress={() => void choose(slot, 'camera')}
                  />
                </View>
                <View style={styles.flex}>
                  <Button
                    title="Choose photo"
                    accessibilityLabel={`Choose ${slot} photo`}
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onPress={() => void choose(slot, 'library')}
                  />
                </View>
              </View>
              {slotProblem ? (
                <View style={styles.problem}>
                  <Text style={styles.error} accessibilityRole="alert">
                    {describeAvatarError(slotProblem)}
                  </Text>
                  {slotProblem instanceof PhotoError &&
                  slotProblem.reason === 'permission_denied' ? (
                    <Button
                      title="Open Settings"
                      variant="secondary"
                      size="sm"
                      onPress={() => void Linking.openSettings()}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}

        {createAvatar.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeAvatarError(createAvatar.error)}
            {isApiError(createAvatar.error, 'CONSENT_REQUIRED')
              ? ''
              : ' Please take the photos again.'}
          </Text>
        ) : null}

        <Button
          title="Create avatar"
          onPress={submit}
          disabled={!photos.front}
          loading={createAvatar.isPending}
        />
      </ScrollView>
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
      gap: spacing.lg,
    },
    slot: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colours.border,
    },
    slotTitle: {
      ...typography.body,
      fontWeight: '600',
      color: colours.text,
    },
    hint: {
      ...typography.body,
      color: colours.textSecondary,
      paddingVertical: spacing.lg,
      textAlign: 'center',
    },
    preview: {
      width: '100%',
      aspectRatio: 3 / 4,
      borderRadius: radii.md,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    problem: {
      gap: spacing.sm,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
