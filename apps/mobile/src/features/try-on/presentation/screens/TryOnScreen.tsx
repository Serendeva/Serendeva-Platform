import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  useNavigation,
  type CompositeNavigationProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import type { RootStackParamList } from '../../../../core/navigation/RootNavigator';
import type { TabParamList } from '../../../../core/navigation/TabNavigator';
import {
  Button,
  EmptyState,
  makeStyles,
  MIN_TOUCH_TARGET,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import {
  AvatarStage,
  describeAvatarError,
  useAvatar,
} from '../../../body-scan';
import { useTodaysOutfit } from '../../../outfits';
import { categoryLabel, garmentName, useGarments } from '../../../wardrobe';
import { TRY_ON_PLACEHOLDERS } from '../../placeholders';
import { LookPicker } from '../components/LookPicker';
import { TodaysOutfitCard } from '../components/TodaysOutfitCard';
import { useLook } from '../hooks/useLook';

type TryOnNavigation = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, 'TryOn'>,
  NativeStackNavigationProp<RootStackParamList>
>;

const REFRESH_ICON_SIZE = 24;
const REFRESH_ICON_STROKE = 1.5;
const STAGE_ASPECT = 3 / 4;

/**
 * The Avatar tab: today's outfit, which can be tried on the avatar (`POST /avatar/try-on`), and
 * a way to build a look from the wardrobe (DESIGN_SYSTEM.md §7.2, §13.2).
 *
 * Dressing the avatar in a look built here would first have to save it as an outfit, which adds
 * to the person's outfits (`POST /outfits` keeps what it creates). That is a product decision
 * not made yet, so the screen says it is coming rather than saving outfits behind the person's back.
 */
export function TryOnScreen(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const navigation = useNavigation<TryOnNavigation>();
  const avatar = useAvatar();
  const garments = useGarments();
  const { today, refresh, isRefreshing } = useTodaysOutfit();
  const { look, selectedIds, toggle, clear } = useLook();

  const readyGarments =
    garments.data?.pages
      .flatMap(page => page.items)
      .filter(g => g.status === 'READY') ?? [];

  const header = (
    <ScreenHeader
      title="Today’s outfit"
      subtitle={TRY_ON_PLACEHOLDERS.weather}
      action={
        <Pressable
          onPress={refresh}
          disabled={isRefreshing}
          accessibilityRole="button"
          accessibilityLabel="Refresh today’s outfit"
          accessibilityState={{ busy: isRefreshing, disabled: isRefreshing }}
          style={[styles.refresh, isRefreshing && styles.refreshing]}
        >
          <RefreshCw
            color={colours.text}
            size={REFRESH_ICON_SIZE}
            strokeWidth={REFRESH_ICON_STROKE}
          />
        </Pressable>
      }
    />
  );

  if (avatar.isPending) {
    return (
      <Screen edges={['top']}>
        {header}
        <View
          accessible
          accessibilityLabel="Loading your avatar"
          accessibilityLiveRegion="polite"
          style={styles.padded}
        >
          <Skeleton aspectRatio={STAGE_ASPECT} radius="lg" />
        </View>
      </Screen>
    );
  }

  // A failed background check keeps the last answer on screen; only an empty start errors out.
  if (avatar.data === undefined) {
    return (
      <Screen edges={['top']}>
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
  if (avatar.data === null) {
    return (
      <Screen edges={['top']}>
        {header}
        <EmptyState
          title="Create your avatar"
          message="Try clothes on a 3D avatar with your proportions. It takes one photo."
          actionLabel="Create your avatar"
          onAction={() => navigation.navigate('BodyScanIntro')}
        />
      </Screen>
    );
  }
  if (avatar.data.status === 'FAILED') {
    return (
      <Screen edges={['top']}>
        {header}
        <EmptyState
          title="We couldn’t make your avatar"
          message="Try again with your whole body in frame, in good light."
          actionLabel="Take new photos"
          onAction={() => navigation.navigate('BodyScanIntro')}
        />
      </Screen>
    );
  }

  return (
    <Screen edges={['top']}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.padded, styles.stack]}>
          <AvatarStage avatar={avatar.data} />
          <Button
            title="Your avatar"
            variant="secondary"
            onPress={() => navigation.navigate('BodyScanResult')}
          />
        </View>

        <View style={styles.padded}>
          <TodaysOutfitCard
            today={today}
            onRetry={refresh}
            onOpenWardrobe={() => navigation.navigate('Wardrobe')}
          />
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
          <View style={[styles.padded, styles.stack]}>
            <Text style={styles.sectionTitle}>Your look</Text>
            {look.map(garment => (
              <Text key={garment.id} style={styles.lookItem}>
                {categoryLabel(garment.category)} · {garmentName(garment)}
              </Text>
            ))}
            <Text style={styles.muted}>
              Seeing a look you build here on your avatar is coming soon. You
              can already try on today’s outfit above.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    content: {
      gap: spacing.lg,
      paddingBottom: spacing.xl,
    },
    padded: {
      paddingHorizontal: spacing.lg,
    },
    stack: {
      gap: spacing.md,
    },
    refresh: {
      minWidth: MIN_TOUCH_TARGET,
      minHeight: MIN_TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    refreshing: {
      opacity: 0.5,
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
      ...typography.heading,
      color: colours.text,
    },
    muted: {
      ...typography.body,
      color: colours.textSecondary,
    },
    lookItem: {
      ...typography.body,
      color: colours.text,
    },
  }),
);
