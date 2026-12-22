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
  Input,
  makeStyles,
  radii,
  Screen,
  spacing,
  typography,
} from '../../../../design-system';
import {
  AVATAR_HEIGHT_MAX_CM,
  AVATAR_HEIGHT_MIN_CM,
  parseHeightCm,
} from '../../domain/entities/Avatar';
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
  // Asked before the photos go: a photo cannot show how tall someone is, and the API refuses photos without it.
  const [heightText, setHeightText] = useState('');
  const heightCm = parseHeightCm(heightText);
  const heightProblem =
    heightText.trim() !== '' && heightCm === null
      ? `Enter a height between ${AVATAR_HEIGHT_MIN_CM} and ${AVATAR_HEIGHT_MAX_CM} cm.`
      : undefined;
  const createAvatar = useCreateAvatar();

  // The screen owns drafts. On submit, ownership moves to CreateAvatarUseCase, which
  // deletes them only after the request settles, even if this screen has unmounted.
  const held = useRef(photos);
  const isMounted = useRef(false);
  const isPreparing = useRef(false);
  const isUploading = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      for (const photo of Object.values(held.current))
        discardLocalFile(photo.uri);
      held.current = {};
    };
  }, []);

  const choose = async (slot: Slot, source: PhotoSource) => {
    if (isPreparing.current || isUploading.current) return;
    isPreparing.current = true;
    setProblem(null);
    setBusySlot(slot);
    try {
      const picked = await pickPhoto(source);
      if (picked) {
        if (!isMounted.current) {
          discardLocalFile(picked.uri);
          return;
        }
        const previous = held.current[slot];
        if (previous) discardLocalFile(previous.uri);
        held.current = { ...held.current, [slot]: picked };
        setPhotos(held.current);
      }
    } catch (error) {
      if (isMounted.current) setProblem({ slot, error });
    } finally {
      isPreparing.current = false;
      if (isMounted.current) setBusySlot(null);
    }
  };

  const submit = () => {
    const { front, side } = held.current;
    if (
      !front ||
      heightCm === null ||
      isPreparing.current ||
      isUploading.current
    )
      return;
    isUploading.current = true;
    held.current = {};
    createAvatar.mutate(
      { front, side, heightCm },
      {
        onSuccess: () => {
          setPhotos({}); // already deleted by the upload
          navigation.popToTop();
          navigation.navigate('BodyScanResult');
        },
        // On failure the photos are gone too (they never outlive an upload attempt), so the
        // person retakes them.
        onError: () => setPhotos({}),
        onSettled: () => {
          isUploading.current = false;
        },
      },
    );
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.height}>
          <Input
            label="Height (cm)"
            value={heightText}
            onChangeText={setHeightText}
            keyboardType="decimal-pad"
            placeholder="For example 172"
            error={heightProblem}
            editable={!createAvatar.isPending}
          />
          <Text style={styles.heightNote}>
            Photos cannot show how tall you are, so we use this to size your
            avatar.
          </Text>
        </View>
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
          disabled={!photos.front || heightCm === null || busySlot !== null}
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
    height: {
      gap: spacing.xs,
    },
    heightNote: {
      ...typography.caption,
      color: colours.textSecondary,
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
