import { useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
  Text,
  type LayoutChangeEvent,
  View,
  type ViewInstance,
} from 'react-native';
// Per-icon imports: the package root would bundle every icon, not just these.
import ArrowUpDown from 'lucide-react-native/icons/arrow-up-down';
import ChartColumn from 'lucide-react-native/icons/chart-column';
import Heart from 'lucide-react-native/icons/heart';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  GARMENT_SEARCH_MAX_LENGTH,
  type GarmentCategory,
  type GarmentStyle,
  type Season,
} from '@serendeva/types';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Button,
  Chip,
  EmptyState,
  makeStyles,
  MIN_TOUCH_TARGET,
  Screen,
  ScreenHeader,
  SearchField,
  compactHitSlop,
  fonts,
  GarmentCard,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
import { CategoryFilter } from '../components/CategoryFilter';
import { FilterSheet } from '../components/FilterSheet';
import { GarmentImage } from '../components/GarmentImage';
import { SortSheet } from '../components/SortSheet';
import { ViewToggle } from '../components/ViewToggle';
import { WardrobeSkeleton } from '../components/WardrobeSkeleton';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useGarments, useWardrobeStats } from '../hooks/useWardrobe';
import type { Garment, WardrobeLayout } from '../types';
import { describeWardrobeError } from '../utils/errors';
import { garmentCardProps } from '../utils/card';
import { activeFilterCount, searchTermOf, toListQuery } from '../utils/filters';
import { pieceCount } from '../utils/insights';
import { CATEGORY_LABELS } from '../utils/labels';
import { DEFAULT_SORT_ID, sortOption, type SortId } from '../utils/sort';
import {
  GRID_COLUMNS,
  GRID_GAP,
  SIDE_PADDING,
  gridTileWidth,
} from '../utils/layout';

const INSIGHTS_ICON_SIZE = 24;
const INSIGHTS_ICON_STROKE = 1.5;

/** A pause in typing this long means the person has finished the word. */
const SEARCH_DEBOUNCE_MS = 300;

type OpenSheet = 'sort' | 'filter' | null;

/** An emptied search box applies at once; typing waits for a pause. */
const isBlank = (text: string): boolean => text.trim() === '';

export function WardrobeScreen(): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { width } = useWindowDimensions();

  const [category, setCategory] = useState<GarmentCategory | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [style, setStyle] = useState<GarmentStyle | null>(null);
  const [season, setSeason] = useState<Season | null>(null);
  const [sortId, setSortId] = useState<SortId>(DEFAULT_SORT_ID);
  const [openSheet, setOpenSheet] = useState<OpenSheet>(null);
  const sortChip = useRef<ViewInstance>(null);
  const filterChip = useRef<ViewInstance>(null);
  const [layout, setLayout] = useState<WardrobeLayout>('grid');
  const [pulling, setPulling] = useState(false);
  const [footerHeight, setFooterHeight] = useState(0);

  // The search, sort and filters live in this screen's state, not in navigation params
  // (DESIGN_SYSTEM.md §6): the Wardrobe is a tab, which stays mounted, so they survive a
  // switch to another tab, and a tab has no params to put them in.
  const search = useDebouncedValue(searchText, SEARCH_DEBOUNCE_MS, isBlank);
  const find = { category, favoritesOnly, search, style, season, sortId };
  const searchTerm = searchTermOf(search);
  const filterCount = activeFilterCount(find);
  const isSearching = searchTerm !== undefined;
  const isFiltering = filterCount > 0;
  const isNarrowed = isSearching || isFiltering;

  const garments = useGarments(toListQuery(find));
  const stats = useWardrobeStats();

  const openGarment = (garment: Garment) =>
    navigation.navigate('GarmentDetail', { garmentId: garment.id });
  const addClothing = () => navigation.navigate('AddClothing');

  const measureFooter = (event: LayoutChangeEvent) =>
    setFooterHeight(event.nativeEvent.layout.height);

  const clearSearch = () => setSearchText('');
  const clearFilters = () => {
    setStyle(null);
    setSeason(null);
  };
  const closeSheet = () => setOpenSheet(null);

  const refresh = async () => {
    setPulling(true);
    await Promise.all([garments.refetch(), stats.refetch()]);
    setPulling(false);
  };

  const tileWidth = gridTileWidth(width);
  const items = garments.data?.pages.flatMap(page => page.items) ?? [];
  // How many match, once the answer for the current search and filters is in.
  const foundCount = garments.isPlaceholderData
    ? undefined
    : garments.data?.pages[0]?.pagination?.total;
  // The failed-load, empty-wardrobe, empty-category and no-match states already offer their own
  // action; a second button would make two primary actions on one screen (and the floating
  // footer would sit over the centred message). "Nothing favourite yet" has none, so keeps it.
  // A list that failed to load is not replaced by the rows of another search, filter or order
  // (they would sit under the wrong controls): only a refresh of the very same list keeps its
  // rows, with a note.
  const loadFailed = !garments.data && !garments.isPending;
  const refreshFailed =
    garments.isRefetchError && !garments.isFetchNextPageError;
  // While the answer for a changed search is on its way, the rows shown belong to the old one.
  const isWaitingForEmpty = garments.isPlaceholderData && items.length === 0;
  const showAddFooter = !(
    loadFailed ||
    (garments.data && items.length === 0 && (!favoritesOnly || isNarrowed))
  );

  const renderContent = () => {
    // Nothing to keep on screen yet: first load, or a changed search after an empty answer
    // (whose "no matches" would be about the old term).
    if (garments.isPending || isWaitingForEmpty) {
      return <WardrobeSkeleton layout={layout} />;
    }

    // Only when there is nothing to show: a failed next page or background refresh keeps
    // `isError` set alongside the items already loaded, and those must stay on screen.
    if (loadFailed) {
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
      if (isSearching) {
        return (
          <EmptyState
            title={`No matches for “${searchTerm}”`}
            message="Try another word, or clear the search."
            actionLabel="Clear search"
            onAction={clearSearch}
          />
        );
      }
      if (isFiltering) {
        return (
          <EmptyState
            title="Nothing matches these filters"
            message="Try fewer filters, or clear them to see everything."
            actionLabel="Clear filters"
            onAction={clearFilters}
          />
        );
      }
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
        accessibilityState={{ busy: garments.isPlaceholderData }}
        style={garments.isPlaceholderData ? styles.updating : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
            <GarmentCard
              {...garmentCardProps(item)}
              // The status badge says it; a caption on the picture would say it twice.
              image={
                <GarmentImage
                  garment={item}
                  shape="portrait"
                  showStatusText={false}
                />
              }
              layout={layout}
              onPress={() => openGarment(item)}
            />
          </View>
        )}
        // Load the next page a screen-height before the end, so scrolling rarely waits.
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (
            garments.hasNextPage &&
            !garments.isFetchingNextPage &&
            !garments.isPlaceholderData
          ) {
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

  const sortLabel = sortOption(sortId).shortLabel;
  // "N found" is for a search or style/season filter, the choices the category totals cannot
  // describe; a category or favourites view keeps "N pieces" beside its chip counts. Until a
  // narrowed list has its own count there is none to show (the whole wardrobe's would mislead).
  const subtitle = isNarrowed
    ? foundCount !== undefined
      ? `${foundCount} found`
      : garments.isPlaceholderData
        ? 'Searching…'
        : undefined
    : stats.data
      ? pieceCount(stats.data.totalCount)
      : undefined;

  return (
    <Screen edges={['top']}>
      <ScreenHeader
        title="Wardrobe"
        subtitle={subtitle}
        action={
          <Pressable
            onPress={() => navigation.navigate('WardrobeInsights')}
            accessibilityRole="button"
            accessibilityLabel="Wardrobe insights"
            style={styles.insights}
          >
            <ChartColumn
              color={colours.text}
              size={INSIGHTS_ICON_SIZE}
              strokeWidth={INSIGHTS_ICON_STROKE}
            />
          </Pressable>
        }
      />

      <View style={styles.search}>
        <SearchField
          value={searchText}
          onChangeText={setSearchText}
          accessibilityLabel="Search your wardrobe"
          placeholder="Search your wardrobe"
          maxLength={GARMENT_SEARCH_MAX_LENGTH}
        />
      </View>

      <View style={styles.filters}>
        <CategoryFilter
          selected={category}
          onSelect={setCategory}
          // The totals are for the whole wardrobe, so would mislead beside a narrowed list.
          stats={isNarrowed ? undefined : stats.data}
        />
        <View style={styles.toolbar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chips}
            contentContainerStyle={styles.chipsContent}
          >
            <Chip
              label="Favourites"
              icon={Heart}
              selected={favoritesOnly}
              onPress={() => setFavoritesOnly(current => !current)}
            />
            <Chip
              ref={sortChip}
              label={sortLabel}
              icon={ArrowUpDown}
              accessibilityLabel={`Sort: ${sortLabel}`}
              onPress={() => setOpenSheet('sort')}
            />
            <Chip
              ref={filterChip}
              label="Filter"
              icon={SlidersHorizontal}
              selected={isFiltering}
              count={isFiltering ? filterCount : undefined}
              accessibilityLabel={
                isFiltering ? `Filter: ${filterCount} active` : 'Filter'
              }
              onPress={() => setOpenSheet('filter')}
            />
          </ScrollView>
          <ViewToggle value={layout} onChange={setLayout} />
        </View>
      </View>

      {refreshFailed ? (
        <View style={styles.notice} accessibilityRole="alert">
          <Text style={styles.noticeText}>
            Couldn’t refresh. Showing earlier results.
          </Text>
          <Button
            title="Try again"
            variant="ghost"
            size="sm"
            onPress={() => void garments.refetch()}
          />
        </View>
      ) : null}

      <View style={styles.content}>
        {renderContent()}
        {showAddFooter ? (
          <View style={styles.footer} onLayout={measureFooter}>
            <Button title="Add garment" onPress={addClothing} />
          </View>
        ) : null}
      </View>

      <SortSheet
        visible={openSheet === 'sort'}
        selected={sortId}
        onSelect={setSortId}
        onClose={closeSheet}
        returnFocusTo={sortChip}
      />
      <FilterSheet
        visible={openSheet === 'filter'}
        style={style}
        season={season}
        onStyleChange={setStyle}
        onSeasonChange={setSeason}
        onClear={clearFilters}
        onClose={closeSheet}
        returnFocusTo={filterChip}
      />
    </Screen>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    insights: {
      minWidth: MIN_TOUCH_TARGET,
      minHeight: MIN_TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    search: {
      paddingHorizontal: SIDE_PADDING,
      paddingBottom: spacing.xs,
    },
    filters: {
      paddingVertical: spacing.xs,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingLeft: SIDE_PADDING,
      paddingRight: SIDE_PADDING,
    },
    chips: {
      flex: 1,
    },
    chipsContent: {
      gap: spacing.sm,
      alignItems: 'center',
      // Room for the chips' extra touch area, which the scroll view would otherwise cut off.
      paddingVertical: compactHitSlop.top,
    },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: SIDE_PADDING,
      paddingRight: spacing.sm,
    },
    noticeText: {
      ...typography.caption,
      fontFamily: fonts.regular,
      color: colours.textSecondary,
      flex: 1,
    },
    updating: {
      opacity: 0.6,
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
