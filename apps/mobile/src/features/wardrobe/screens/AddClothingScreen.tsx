import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  AccessibilityInfo,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Camera from 'lucide-react-native/icons/camera';
import {
  createGarmentSchema,
  type GarmentCategory,
  type GarmentStyle,
} from '@serendeva/types';
import {
  discardLocalFile,
  PhotoError,
  pickPhoto,
  type PhotoSource,
  type PreparedPhoto,
} from '../../../core/capabilities/images/photoCapture';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Card,
  Chip,
  Input,
  makeStyles,
  radii,
  Screen,
  ScreenHeader,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
import { AddingNow } from '../components/AddingNow';
import { useAddGarment } from '../hooks/useWardrobe';
import { describeWardrobeError } from '../utils/errors';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  STYLES,
  STYLE_LABELS,
} from '../utils/labels';

type Props = NativeStackScreenProps<RootStackParamList, 'AddClothing'>;

const NAME_MAX = 120;
const CAMERA_ICON_SIZE = 24;
const CAMERA_ICON_STROKE = 1.5;
const ICON_DISC = 56;

export function AddClothingScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoProblem, setPhotoProblem] = useState<unknown>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string>();
  // null = leave it to be detected from the photo.
  const [category, setCategory] = useState<GarmentCategory | null>(null);
  const [style, setStyle] = useState<GarmentStyle | null>(null);
  // Garments added on this screen, newest first: each gets an "Adding now" row.
  const [added, setAdded] = useState<readonly string[]>([]);
  const addGarment = useAddGarment();
  const held = useRef<PreparedPhoto | null>(null);
  const uploading = useRef<PreparedPhoto | null>(null);
  const isMounted = useRef(false);
  const isPreparingPhoto = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      // An in-flight upload still needs its file. Its continuation below owns cleanup.
      if (held.current && held.current !== uploading.current)
        discardLocalFile(held.current.uri);
      held.current = null;
    };
  }, []);

  const handleChoosePhoto = async (source: PhotoSource) => {
    if (isPreparingPhoto.current || uploading.current) return;
    isPreparingPhoto.current = true;
    setPhotoProblem(null);
    setIsPreparing(true);
    try {
      const picked = await pickPhoto(source);
      if (picked) {
        if (!isMounted.current) {
          discardLocalFile(picked.uri);
          return;
        }
        if (held.current) discardLocalFile(held.current.uri);
        held.current = picked;
        setPhoto(picked);
      } // null = cancelled: keep whatever was there
    } catch (err) {
      if (isMounted.current) setPhotoProblem(err);
    } finally {
      isPreparingPhoto.current = false;
      if (isMounted.current) setIsPreparing(false);
    }
  };

  const handleSubmit = async (): Promise<void> => {
    const submitted = held.current;
    if (isPreparingPhoto.current || uploading.current || !submitted) return;
    // The same rules the API applies to these fields.
    const trimmed = name.trim();
    const parsed = createGarmentSchema.safeParse({
      ...(trimmed && { name: trimmed }),
      ...(category && { category }),
      ...(style && { style }),
    });
    if (!parsed.success) {
      setNameError(`Keep the name under ${NAME_MAX} characters.`);
      return;
    }
    uploading.current = submitted;
    try {
      const garment = await addGarment.mutateAsync({
        photo: submitted,
        name: parsed.data.name,
        category: parsed.data.category,
        style: parsed.data.style,
      });
      discardLocalFile(submitted.uri);
      held.current = null;
      if (!isMounted.current) return;
      // Stay here: the new garment appears under "Adding now", ready for the next one.
      setAdded(current => [garment.id, ...current]);
      setPhoto(null);
      setName('');
      setCategory(null);
      setStyle(null);
      void AccessibilityInfo.announceForAccessibility(
        'Added. We are analysing the photo.',
      );
    } catch {
      // The mutation shows the error. Keep the draft for retry while this form is open.
    } finally {
      uploading.current = null;
      if (!isMounted.current) discardLocalFile(submitted.uri);
    }
  };

  const permissionDenied =
    photoProblem instanceof PhotoError &&
    photoProblem.reason === 'permission_denied';
  const photoMessage =
    photoProblem === null ? null : describeWardrobeError(photoProblem);
  const isBusy = isPreparing || addGarment.isPending;

  return (
    <Screen>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScreenHeader title="Add garment" onBack={navigation.goBack} />
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Card
            style={[styles.capture, photoMessage ? styles.captureError : null]}
          >
            {photo ? (
              <Image
                source={{ uri: photo.uri }}
                style={styles.preview}
                resizeMode="cover"
                accessibilityLabel="Selected photo"
              />
            ) : (
              <>
                <View style={styles.iconDisc}>
                  <Camera
                    color={colours.text}
                    size={CAMERA_ICON_SIZE}
                    strokeWidth={CAMERA_ICON_STROKE}
                  />
                </View>
                <Text style={styles.captureHeading}>
                  Lay it flat on a plain surface
                </Text>
                <Text style={styles.captureTip}>
                  Good light, one garment, no shadows. We remove the background
                  and fill in the details.
                </Text>
              </>
            )}
          </Card>

          {photoMessage ? (
            <View style={styles.photoMessage}>
              <Text style={styles.error} accessibilityRole="alert">
                {photoMessage}
              </Text>
              {permissionDenied ? (
                <Button
                  title="Open Settings"
                  variant="secondary"
                  onPress={() => void Linking.openSettings()}
                />
              ) : null}
            </View>
          ) : null}

          {photo ? (
            <View style={styles.photoActions}>
              <View style={styles.flex}>
                <Button
                  title="Retake"
                  variant="secondary"
                  onPress={() => void handleChoosePhoto('camera')}
                  disabled={isBusy}
                />
              </View>
              <View style={styles.flex}>
                <Button
                  title="Choose another"
                  variant="secondary"
                  onPress={() => void handleChoosePhoto('library')}
                  disabled={isBusy}
                />
              </View>
            </View>
          ) : (
            <View style={styles.stack}>
              <Button
                title="Take photo"
                onPress={() => void handleChoosePhoto('camera')}
                loading={isPreparing}
              />
              <Button
                title="Choose from gallery"
                variant="secondary"
                onPress={() => void handleChoosePhoto('library')}
                disabled={isPreparing}
              />
            </View>
          )}

          {photo ? (
            <>
              <Input
                label="Name (optional)"
                testID="garment-name"
                value={name}
                onChangeText={text => {
                  setName(text);
                  if (nameError) setNameError(undefined);
                }}
                error={nameError}
                placeholder="e.g. Blue Oxford Shirt"
                autoCapitalize="words"
                maxLength={NAME_MAX + 1}
                returnKeyType="done"
              />

              <View style={styles.group}>
                <Text style={styles.groupLabel}>Category</Text>
                <View style={styles.choices}>
                  <Chip
                    label="Detect for me"
                    selected={category === null}
                    onPress={() => setCategory(null)}
                  />
                  {CATEGORIES.map(option => (
                    <Chip
                      key={option}
                      label={CATEGORY_LABELS[option]}
                      selected={category === option}
                      onPress={() => setCategory(option)}
                    />
                  ))}
                </View>
              </View>

              <View style={styles.group}>
                <Text style={styles.groupLabel}>Style (optional)</Text>
                <View style={styles.choices}>
                  {STYLES.map(option => (
                    <Chip
                      key={option}
                      label={STYLE_LABELS[option]}
                      selected={style === option}
                      // Tapping the chosen style again clears it.
                      onPress={() => setStyle(style === option ? null : option)}
                    />
                  ))}
                </View>
              </View>

              {addGarment.isError ? (
                <Text style={styles.error} accessibilityRole="alert">
                  {describeWardrobeError(addGarment.error)}
                </Text>
              ) : null}

              <Button
                title="Add garment"
                testID="garment-submit"
                onPress={() => void handleSubmit()}
                disabled={isPreparing}
                loading={addGarment.isPending}
              />
            </>
          ) : null}

          <AddingNow
            ids={added}
            onView={garmentId =>
              navigation.navigate('GarmentDetail', { garmentId })
            }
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
      paddingTop: spacing.sm,
      gap: spacing.lg,
    },
    capture: {
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.lg,
      borderStyle: 'dashed',
      borderColor: colours.borderStrong,
    },
    captureError: {
      borderColor: colours.error,
    },
    iconDisc: {
      width: ICON_DISC,
      height: ICON_DISC,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colours.surfaceMuted,
    },
    captureHeading: {
      ...typography.heading,
      color: colours.text,
      textAlign: 'center',
    },
    captureTip: {
      ...typography.bodySmall,
      color: colours.textSecondary,
      textAlign: 'center',
    },
    preview: {
      width: '100%',
      aspectRatio: 4 / 5,
      borderRadius: radii.lg,
      backgroundColor: colours.surfaceMuted,
    },
    stack: {
      gap: spacing.sm,
    },
    photoActions: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    photoMessage: {
      gap: spacing.sm,
      marginTop: -spacing.sm,
    },
    group: {
      gap: spacing.sm,
    },
    groupLabel: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    choices: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
