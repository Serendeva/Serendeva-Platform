import type { ReactElement } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  makeStyles,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
} from '../../../../design-system';
import { isGenerating } from '../../domain/entities/Avatar';
import { AvatarStage } from '../components/AvatarStage';
import { useAvatar, useDeleteAvatar } from '../hooks/useAvatar';
import { describeAvatarError } from '../utils/avatarErrors';

type Props = NativeStackScreenProps<RootStackParamList, 'BodyScanResult'>;

const STAGE_ASPECT = 3 / 4;

/** "Your avatar": its status while being made, then the 3D view with retake and delete. */
export function BodyScanResultScreen({ navigation }: Props): ReactElement {
  const styles = useStyles();
  const avatar = useAvatar();
  const deleteAvatar = useDeleteAvatar();
  const handleRetake = () => navigation.navigate('BodyScanIntro');
  const header = (
    <ScreenHeader title="Your avatar" onBack={navigation.goBack} />
  );

  if (avatar.isPending) {
    return (
      <Screen>
        {header}
        <View
          accessible
          accessibilityLabel="Loading your avatar"
          accessibilityLiveRegion="polite"
          style={styles.content}
        >
          <Skeleton aspectRatio={STAGE_ASPECT} radius="lg" />
        </View>
      </Screen>
    );
  }

  // A failed background check keeps the last answer on screen; only an empty start errors out.
  if (avatar.data === undefined) {
    return (
      <Screen>
        {header}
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
      <Screen>
        {header}
        <EmptyState
          title="No avatar yet"
          message="Create one from a photo of you to try clothes on."
          actionLabel="Create your avatar"
          onAction={handleRetake}
        />
      </Screen>
    );
  }

  if (current.status === 'FAILED') {
    return (
      <Screen>
        {header}
        <EmptyState
          title="We couldn’t make your avatar"
          message="This is usually the photo: try again with your whole body in frame, in good light."
          actionLabel="Take new photos"
          onAction={handleRetake}
        />
      </Screen>
    );
  }

  const handleConfirmDelete = () => {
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
  const isMaking = isGenerating(current);

  return (
    <Screen>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <AvatarStage avatar={current} />

        {deleteAvatar.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeAvatarError(deleteAvatar.error)}
          </Text>
        ) : null}

        <Button
          title="Looks right"
          onPress={() => navigation.popToTop()}
          disabled={isMaking}
        />
        <Button
          title="Retake photos"
          variant="ghost"
          onPress={handleRetake}
          disabled={isMaking}
        />
        <Button
          title="Delete avatar"
          variant="danger"
          onPress={handleConfirmDelete}
          loading={deleteAvatar.isPending}
        />
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      gap: spacing.md,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
  }),
);
