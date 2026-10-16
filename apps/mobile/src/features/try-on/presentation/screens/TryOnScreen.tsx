import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import {
  Button,
  EmptyState,
  Screen,
  colours,
  radii,
  spacing,
  typography,
} from '../../../../design-system';
import {
  AvatarGenerating,
  AvatarViewer,
  describeAvatarError,
  isGenerating,
  useAvatar,
} from '../../../body-scan';
import { categoryLabel, garmentName, useGarments } from '../../../wardrobe';
import { LookPicker } from '../components/LookPicker';
import { useLook } from '../hooks/useLook';

/**
 * Try on: the avatar in 3D with a look built from the wardrobe beside it.
 *
 * Dressing the avatar in the chosen garments needs the API's try-on render
 * (`POST /avatar/try-on`), whose contract has not been defined yet. Until it lands the
 * screen says so plainly rather than faking a fit.
 */
export function TryOnScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const avatar = useAvatar();
  const garments = useGarments();
  const { look, selectedIds, toggle, clear } = useLook();

  const readyGarments =
    garments.data?.pages
      .flatMap(page => page.items)
      .filter(g => g.status === 'READY') ?? [];

  const header = (
    <View style={styles.header}>
      <Text style={styles.title} accessibilityRole="header">
        Try on
      </Text>
      {avatar.data ? (
        <Button
          title="Your avatar"
          variant="secondary"
          size="sm"
          onPress={() => navigation.navigate('BodyScanResult')}
        />
      ) : null}
    </View>
  );

  const renderAvatar = () => {
    if (avatar.isPending) {
      return (
        <View style={styles.centred}>
          <ActivityIndicator
            color={colours.primary}
            accessibilityLabel="Loading your avatar"
          />
        </View>
      );
    }
    if (avatar.data === undefined) {
      return (
        <EmptyState
          title="Couldn’t load your avatar"
          message={describeAvatarError(avatar.error)}
          actionLabel="Try again"
          onAction={() => void avatar.refetch()}
        />
      );
    }
    if (avatar.data === null) {
      return (
        <EmptyState
          title="Create your avatar"
          message="Try clothes on a 3D avatar with your proportions. It takes one photo."
          actionLabel="Create your avatar"
          onAction={() => navigation.navigate('BodyScanIntro')}
        />
      );
    }
    if (avatar.data.status === 'FAILED') {
      return (
        <EmptyState
          title="We couldn’t make your avatar"
          message="Try again with your whole body in frame, in good light."
          actionLabel="Take new photos"
          onAction={() => navigation.navigate('BodyScanIntro')}
        />
      );
    }
    return null;
  };

  const blocked = renderAvatar();
  if (blocked) {
    return (
      <Screen edges={['top']}>
        {header}
        <View style={styles.flex}>{blocked}</View>
      </Screen>
    );
  }

  const current = avatar.data;
  return (
    <Screen edges={['top']}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.padded}>
          {current && isGenerating(current) ? (
            <AvatarGenerating />
          ) : current ? (
            <AvatarViewer avatar={current} />
          ) : null}
        </View>

        <View style={styles.section}>
          <View style={[styles.padded, styles.sectionHeader]}>
            <Text style={styles.sectionTitle}>Build a look</Text>
            {look.length > 0 ? (
              <Button
                title="Clear"
                variant="secondary"
                size="sm"
                onPress={clear}
              />
            ) : null}
          </View>
          {readyGarments.length > 0 ? (
            <LookPicker
              garments={readyGarments}
              selectedIds={selectedIds}
              onToggle={toggle}
            />
          ) : (
            <Text style={[styles.padded, styles.muted]}>
              {garments.isPending
                ? 'Loading your wardrobe…'
                : 'Add clothes to your wardrobe to build a look.'}
            </Text>
          )}
        </View>

        {look.length > 0 ? (
          <View style={[styles.padded, styles.lookCard]}>
            <Text style={styles.sectionTitle}>Your look</Text>
            {look.map(garment => (
              <Text key={garment.id} style={styles.lookItem}>
                {categoryLabel(garment.category)} · {garmentName(garment)}
              </Text>
            ))}
            <Text style={styles.muted}>
              Seeing it on your avatar is coming soon: fitting clothes onto
              avatars is still being built.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: {
    ...typography.h1,
    color: colours.text,
  },
  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    gap: spacing.lg,
    paddingBottom: spacing.xl,
  },
  padded: {
    paddingHorizontal: spacing.lg,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    ...typography.body,
    fontWeight: '600',
    color: colours.text,
  },
  muted: {
    ...typography.body,
    color: colours.textSecondary,
  },
  lookCard: {
    gap: spacing.xs,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colours.border,
    backgroundColor: colours.surface,
  },
  lookItem: {
    ...typography.body,
    color: colours.text,
  },
});
