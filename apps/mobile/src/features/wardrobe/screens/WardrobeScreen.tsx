import { useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  type LayoutChangeEvent,
  View,
} from 'react-native';
// Per-icon import: the package root would bundle every icon, not just this one.
import Heart from 'lucide-react-native/icons/heart';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { GarmentCategory } from '@serendeva/types';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Chip,
  EmptyState,
  makeStyles,
  Screen,
  ScreenHeader,
  spacing,
  useTheme,
} from '../../../design-system';
import { CategoryFilter } from '../components/CategoryFilter';
import { ClothingCard } from '../components/ClothingCard';
import { ViewToggle } from '../components/ViewToggle';
import { WardrobeSkeleton } from '../components/WardrobeSkeleton';
import { useGarments, useWardrobeStats } from '../hooks/useWardrobe';
import type { Garment, WardrobeLayout } from '../types';
import { describeWardrobeError } from '../utils/errors';
import { CATEGORY_LABELS } from '../utils/labels';
import {
  GRID_COLUMNS,
  GRID_GAP,
  SIDE_PADDING,
  gridTileWidth,
} from '../utils/layout';

function pieceCount(count: number): string {
  return count === 1 ? '1 piece' : `${count} pieces`;
}

export function WardrobeScreen(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { width } = useWindowDimensions();

  const [category, setCategory] = useState<GarmentCategory | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [layout, setLayout] = useState<WardrobeLayout>('grid');
  const [pulling, setPulling] = useState(false);
  const [footerHeight, setFooterHeight] = useState(0);

  const garments = useGarments({
    category: category ?? undefined,
    isFavorite: favoritesOnly || undefined,
  });
  const stats = useWardrobeStats();

  const openGarment = (garment: Garment) =>
    navigation.navigate('GarmentDetail', { garmentId: garment.id });
  const addClothing = () => navigation.navigate('AddClothing');

  const measureFooter = (event: LayoutChangeEvent) =>
    setFooterHeight(event.nativeEvent.layout.height);

  const refresh = async () => {
    setPulling(true);
    await Promise.all([garments.refetch(), stats.refetch()]);
    setPulling(false);
  };

  const tileWidth = gridTileWidth(width);
  const items = garments.data?.pages.flatMap(page => page.items) ?? [];
  // The failed-load, empty-wardrobe and empty-category states already offer their own action;
  // a second button would make two primary actions on one screen (and the floating footer
  // would sit over the centred message). Every other state keeps the footer.
  const loadFailed = !garments.data && !garments.isPending;
  const showAddFooter = !(
    loadFailed ||
    (garments.data && items.length === 0 && !favoritesOnly)
  );

  const renderContent = () => {
    if (garments.isPending) return <WardrobeSkeleton layout={layout} />;

    // Only when there is nothing to show: a failed next page or background refresh keeps
    // `isError` set alongside the items already loaded, and those must stay on screen.
    if (!garments.data) {
      return (
        <EmptyState
          title="Couldn’t load your wardrobe"
          message={describeWardrobeError(garments.error)}
          actionLabel="Try again"
          onAction={() => void refresh()}
        />
      );
    }

    if (items.length === 0) {
      if (favoritesOnly) {
        return (
          <EmptyState
            title="No favourites here yet"
            message="Tap the heart on an item to keep it close at hand."
          />
        );
      }
      if (category) {
        return (
          <EmptyState
            title={`No ${CATEGORY_LABELS[category].toLowerCase()} yet`}
            message="Items you add in this category will show up here."
            actionLabel="Add garment"
            onAction={addClothing}
          />
        );
      }
      return (
        <EmptyState
          title="Your wardrobe is empty"
          message="Add your first item to start building outfits."
          actionLabel="Add garment"
          onAction={addClothing}
        />
      );
    }

    const isGrid = layout === 'grid';
    return (
      <FlatList
        // FlatList cannot change its column count in place; a new key remounts it.
        key={layout}
        testID="wardrobe-list"
        data={items}
        keyExtractor={garment => garment.id}
        numColumns={isGrid ? GRID_COLUMNS : 1}
        columnWrapperStyle={isGrid ? styles.gridRow : undefined}
        contentContainerStyle={[
          styles.listContent,
          // The last row must be able to scroll clear of the footer that floats over the list.
          { paddingBottom: spacing.xl + footerHeight },
        ]}
        renderItem={({ item }) => (
          <View style={isGrid ? { width: tileWidth } : undefined}>
            <ClothingCard
              garment={item}
              layout={layout}
              onPress={openGarment}
            />
          </View>
        )}
        // Load the next page a screen-height before the end, so scrolling rarely waits.
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (garments.hasNextPage && !garments.isFetchingNextPage) {
            void garments.fetchNextPage();
          }
        }}
        ListFooterComponent={
          garments.isFetchingNextPage ? (
            <ActivityIndicator
              color={colours.primary}
              accessibilityLabel="Loading more"
              style={styles.listFooter}
            />
          ) : garments.isFetchNextPageError ? (
            <View style={styles.listFooter}>
              <Button
                title="Couldn’t load more — try again"
                variant="secondary"
                size="sm"
                onPress={() => void garments.fetchNextPage()}
              />
            </View>
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => void refresh()}
            tintColor={colours.primary}
          />
        }
      />
    );
  };

  return (
    <Screen edges={['top']}>
      <ScreenHeader
        title="Wardrobe"
        subtitle={stats.data ? pieceCount(stats.data.totalCount) : undefined}
      />

      <View style={styles.filters}>
        <CategoryFilter
          selected={category}
          onSelect={setCategory}
          stats={stats.data}
        />
        <View style={styles.toolbar}>
          <Chip
            label="Favourites"
            icon={Heart}
            selected={favoritesOnly}
            onPress={() => setFavoritesOnly(current => !current)}
          />
          <ViewToggle value={layout} onChange={setLayout} />
        </View>
      </View>

      <View style={styles.content}>
        {renderContent()}
        {showAddFooter ? (
          <View style={styles.footer} onLayout={measureFooter}>
            <Button title="Add garment" onPress={addClothing} />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    filters: {
      paddingVertical: spacing.xs,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SIDE_PADDING,
    },
    content: {
      flex: 1,
    },
    listContent: {
      paddingHorizontal: SIDE_PADDING,
      paddingTop: spacing.sm,
      gap: GRID_GAP,
    },
    gridRow: {
      gap: GRID_GAP,
    },
    listFooter: {
      paddingVertical: spacing.lg,
    },
    footer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: SIDE_PADDING,
      paddingVertical: spacing.md,
      backgroundColor: colours.backgroundTranslucent,
    },
  }),
);
