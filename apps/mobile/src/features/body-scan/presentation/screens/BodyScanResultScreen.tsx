import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  Screen,
  colours,
  spacing,
  typography,
} from '../../../../design-system';
import { isGenerating } from '../../domain/entities/Avatar';
import { AvatarGenerating } from '../components/AvatarStatus';
import { AvatarViewer } from '../components/AvatarViewer';
import { useAvatar, useDeleteAvatar } from '../hooks/useAvatar';
import { describeAvatarError } from '../utils/avatarErrors';

type Props = NativeStackScreenProps<RootStackParamList, 'BodyScanResult'>;

/** "Your avatar": its status while being made, then the 3D view with retake and delete. */
export function BodyScanResultScreen({ navigation }: Props) {
  const avatar = useAvatar();
  const deleteAvatar = useDeleteAvatar();
  const retake = () => navigation.navigate('BodyScanIntro');

  if (avatar.isPending) {
    return (
      <Screen edges={['bottom']}>
        <View style={styles.centred}>
          <ActivityIndicator
            color={colours.primary}
            accessibilityLabel="Loading your avatar"
          />
        </View>
      </Screen>
    );
  }

  // A failed background check keeps the last answer on screen; only an empty start errors out.
  if (avatar.data === undefined) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          title="Couldn’t load your avatar"
          message={describeAvatarError(avatar.error)}
          actionLabel="Try again"
          onAction={() => void avatar.refetch()}
        />
      </Screen>
    );
  }

  const current = avatar.data;
  if (current === null) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          title="No avatar yet"
          message="Create one from a photo of you to try clothes on."
          actionLabel="Create your avatar"
          onAction={retake}
        />
      </Screen>
    );
  }

  if (current.status === 'FAILED') {
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          title="We couldn’t make your avatar"
          message="This is usually the photo: try again with your whole body in frame, in good light."
          actionLabel="Take new photos"
          onAction={retake}
        />
      </Screen>
    );
  }

  const confirmDelete = () => {
    Alert.alert(
      'Delete your avatar?',
      'Your 3D avatar will be removed. You can create a new one any time.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteAvatar.mutate(),
        },
      ],
    );
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {isGenerating(current) ? (
          <AvatarGenerating />
        ) : (
          <AvatarViewer avatar={current} />
        )}

        {deleteAvatar.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeAvatarError(deleteAvatar.error)}
          </Text>
        ) : null}

        <Button
          title="Retake photos"
          variant="secondary"
          onPress={retake}
          disabled={isGenerating(current)}
        />
        <Button
          title="Delete avatar"
          variant="secondary"
          onPress={confirmDelete}
          loading={deleteAvatar.isPending}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  error: {
    ...typography.caption,
    color: colours.error,
  },
});
