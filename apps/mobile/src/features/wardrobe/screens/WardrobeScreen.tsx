import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { GarmentCategory } from '@serendeva/types';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Chip,
  EmptyState,
  Screen,
  colours,
  spacing,
  typography,
} from '../../../design-system';
import { CategoryFilter } from '../components/CategoryFilter';
import { ClothingCard } from '../components/ClothingCard';
import { ViewToggle } from '../components/ViewToggle';
import { WardrobeSkeleton } from '../components/WardrobeSkeleton';
import { useGarments, useWardrobeStats } from '../hooks/useWardrobe';
import type { Garment, WardrobeLayout } from '../types';
import { describeWardrobeError } from '../utils/errors';
import { CATEGORY_LABELS } from '../utils/labels';

const GRID_COLUMNS = 2;
const GRID_GAP = spacing.md;
const SIDE_PADDING = spacing.lg;

function itemCount(count: number): string {
  return count === 1 ? '1 item' : `${count} items`;
}

export function WardrobeScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { width } = useWindowDimensions();

  const [category, setCategory] = useState<GarmentCategory | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [layout, setLayout] = useState<WardrobeLayout>('grid');
  const [pulling, setPulling] = useState(false);

  const garments = useGarments({
    category: category ?? undefined,
    favoritesOnly: favoritesOnly || undefined,
  });
  const stats = useWardrobeStats();

  const openGarment = (garment: Garment) =>
    navigation.navigate('GarmentDetail', { garmentId: garment.id });
  const addClothing = () => navigation.navigate('AddClothing');

  const refresh = async () => {
    setPulling(true);
    await Promise.all([garments.refetch(), stats.refetch()]);
    setPulling(false);
  };

  // A fixed width per tile, so a lone tile on the last row does not stretch across both columns.
  const tileWidth =
    (width - SIDE_PADDING * 2 - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;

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

    const items = garments.data.pages.flatMap(page => page.items);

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
            actionLabel="Add clothing"
            onAction={addClothing}
          />
        );
      }
      return (
        <EmptyState
          title="Your wardrobe is empty"
          message="Add your first item to start building outfits."
          actionLabel="Add clothing"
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
        contentContainerStyle={styles.listContent}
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
              style={styles.footer}
            />
          ) : garments.isFetchNextPageError ? (
            <View style={styles.footer}>
              <Button
                title="Couldn’t load more — try again"
                variant="secondary"
                size="sm"
                onPress={() => void garments.fetchNextPage()}
              />
            </View>
          ) : null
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
      <View style={styles.header}>
        <View>
          <Text style={styles.title} accessibilityRole="header">
            Wardrobe
          </Text>
          {stats.data ? (
            <Text style={styles.subtitle}>
              {itemCount(stats.data.totalCount)}
            </Text>
          ) : null}
        </View>
        <Button title="Add" size="sm" onPress={addClothing} />
      </View>

      <View style={styles.filters}>
        <CategoryFilter
          selected={category}
          onSelect={setCategory}
          stats={stats.data}
        />
        <View style={styles.toolbar}>
          <Chip
            label="♥ Favourites"
            selected={favoritesOnly}
            onPress={() => setFavoritesOnly(current => !current)}
          />
          <ViewToggle value={layout} onChange={setLayout} />
        </View>
      </View>

      <View style={styles.content}>{renderContent()}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIDE_PADDING,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: {
    ...typography.h1,
    color: colours.text,
  },
  subtitle: {
    ...typography.caption,
    color: colours.textSecondary,
  },
  filters: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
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
    paddingBottom: spacing.xl,
    gap: GRID_GAP,
  },
  gridRow: {
    gap: GRID_GAP,
  },
  footer: {
    paddingVertical: spacing.lg,
  },
});
