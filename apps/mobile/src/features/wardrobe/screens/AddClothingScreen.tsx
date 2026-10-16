import { useState } from 'react';
import {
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
import {
  createGarmentSchema,
  type GarmentCategory,
  type GarmentStyle,
} from '@serendeva/types';
import {
  PhotoError,
  pickPhoto,
  type PhotoSource,
  type PreparedPhoto,
} from '../../../core/capabilities/images/photoCapture';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Chip,
  Input,
  Screen,
  colours,
  radii,
  spacing,
  typography,
} from '../../../design-system';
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

export function AddClothingScreen({ navigation }: Props) {
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoProblem, setPhotoProblem] = useState<unknown>(null);
  const [preparing, setPreparing] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string>();
  // null = leave it to be detected from the photo.
  const [category, setCategory] = useState<GarmentCategory | null>(null);
  const [style, setStyle] = useState<GarmentStyle | null>(null);
  const addGarment = useAddGarment();

  const choosePhoto = async (source: PhotoSource) => {
    setPhotoProblem(null);
    setPreparing(true);
    try {
      const picked = await pickPhoto(source);
      if (picked) setPhoto(picked); // null = cancelled: keep whatever was there
    } catch (err) {
      setPhotoProblem(err);
    } finally {
      setPreparing(false);
    }
  };

  const submit = () => {
    if (addGarment.isPending) return;
    if (!photo) {
      setPhotoProblem(new Error('photo required'));
      return;
    }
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
    addGarment.mutate(
      {
        photo,
        name: parsed.data.name,
        category: parsed.data.category,
        style: parsed.data.style,
      },
      { onSuccess: () => navigation.goBack() },
    );
  };

  const permissionDenied =
    photoProblem instanceof PhotoError &&
    photoProblem.reason === 'permission_denied';
  const photoMessage =
    photoProblem === null
      ? null
      : photoProblem instanceof PhotoError
        ? describeWardrobeError(photoProblem)
        : 'Add a photo of the item first.';

  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.photo, photoMessage ? styles.photoError : null]}>
            {photo ? (
              <Image
                source={{ uri: photo.uri }}
                style={styles.preview}
                resizeMode="cover"
                accessibilityLabel="Selected photo"
              />
            ) : (
              <Text style={styles.photoHint}>
                Photograph the item flat or on a hanger, in good light.
              </Text>
            )}
            <View style={styles.photoActions}>
              <View style={styles.flex}>
                <Button
                  title={photo ? 'Retake' : 'Take photo'}
                  variant="secondary"
                  size="sm"
                  onPress={() => void choosePhoto('camera')}
                  disabled={preparing || addGarment.isPending}
                />
              </View>
              <View style={styles.flex}>
                <Button
                  title={photo ? 'Choose another' : 'Choose photo'}
                  variant="secondary"
                  size="sm"
                  onPress={() => void choosePhoto('library')}
                  disabled={preparing || addGarment.isPending}
                />
              </View>
            </View>
          </View>
          {photoMessage ? (
            <View style={styles.photoMessage}>
              <Text style={styles.error} accessibilityRole="alert">
                {photoMessage}
              </Text>
              {permissionDenied ? (
                <Button
                  title="Open Settings"
                  variant="secondary"
                  size="sm"
                  onPress={() => void Linking.openSettings()}
                />
              ) : null}
            </View>
          ) : null}

          <Input
            label="Name (optional)"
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
            title="Add to wardrobe"
            onPress={submit}
            loading={addGarment.isPending || preparing}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  photo: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colours.border,
  },
  photoError: {
    borderColor: colours.error,
  },
  preview: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radii.md,
  },
  photoHint: {
    ...typography.body,
    color: colours.textSecondary,
    textAlign: 'center',
    paddingVertical: spacing.xl,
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
});
