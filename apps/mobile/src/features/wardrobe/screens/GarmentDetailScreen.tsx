import type { ReactElement, ReactNode } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Heart from 'lucide-react-native/icons/heart';
import { isApiError } from '../../../core/api/errors';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  makeStyles,
  radii,
  Screen,
  ScreenHeader,
  Skeleton,
  spacing,
  typography,
  useTheme,
} from '../../../design-system';
import { GarmentImage } from '../components/GarmentImage';
import {
  useDeleteGarment,
  useGarment,
  useToggleFavorite,
} from '../hooks/useWardrobe';
import { GARMENT_PLACEHOLDERS } from '../placeholders';
import type { Garment } from '../types';
import { describeWardrobeError } from '../utils/errors';
import {
  categoryLabel,
  formatDate,
  garmentName,
  STATUS_LABELS,
  STYLE_LABELS,
  wearSummary,
} from '../utils/labels';

type Props = NativeStackScreenProps<RootStackParamList, 'GarmentDetail'>;

const HEART_SIZE = 24;
const HEART_STROKE = 1.5;
const SWATCH_SIZE = 20;
/** The image frame's shape, the same 4:5 `GarmentImage` uses for `portrait`. */
const IMAGE_ASPECT = 4 / 5;
const NAME_SKELETON_HEIGHT = 32;
const BADGE_SKELETON = { width: 72, height: 24 } as const;
const FACTS_SKELETON_HEIGHT = 192;

/** What the user should know about a garment that is not ready, in a sentence. */
function statusNotice(garment: Garment): string | null {
  switch (garment.status) {
    case 'UPLOADING':
    case 'PROCESSING':
      return 'We’re analysing this photo. Its category, colour and style will appear here when that’s done.';
    case 'FAILED':
      return 'We couldn’t process this photo. Try adding the item again with a clearer picture.';
    default:
      return null;
  }
}

function Fact({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <View style={styles.factValue}>{children}</View>
    </View>
  );
}

/** The detail screen's shape while the item loads: the same blocks, so nothing jumps when it arrives. */
function DetailSkeleton(): ReactElement {
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityLabel="Loading item"
      accessibilityLiveRegion="polite"
      style={styles.content}
    >
      <Skeleton aspectRatio={IMAGE_ASPECT} radius="lg" />
      <Skeleton width="60%" height={NAME_SKELETON_HEIGHT} radius="sm" />
      <View style={styles.badges}>
        <Skeleton {...BADGE_SKELETON} radius="md" />
        <Skeleton {...BADGE_SKELETON} radius="md" />
      </View>
      <Skeleton height={FACTS_SKELETON_HEIGHT} radius="lg" />
    </View>
  );
}

export function GarmentDetailScreen({
  route,
  navigation,
}: Props): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const garment = useGarment(route.params.garmentId);
  const toggleFavorite = useToggleFavorite();
  const deleteGarment = useDeleteGarment();

  if (garment.isPending) {
    return (
      <Screen>
        <ScreenHeader title="Garment" onBack={navigation.goBack} />
        <DetailSkeleton />
      </Screen>
    );
  }

  // A failed background refresh (the item is polled while processing) keeps the last data;
  // the error page is only for when there is nothing to show, or the item is known to be gone.
  const gone = isApiError(garment.error, 'GARMENT_NOT_FOUND');
  if (!garment.data || gone) {
    return (
      <Screen>
        <ScreenHeader title="Garment" onBack={navigation.goBack} />
        <EmptyState
          title={gone ? 'This item is gone' : 'Couldn’t load this item'}
          message={
            gone
              ? 'It is no longer in your wardrobe.'
              : describeWardrobeError(garment.error)
          }
          actionLabel={gone ? 'Back to wardrobe' : 'Try again'}
          onAction={gone ? navigation.goBack : () => void garment.refetch()}
        />
      </Screen>
    );
  }

  const item = garment.data;
  const notice = statusNotice(item);

  const handleConfirmDelete = () => {
    Alert.alert(
      `Delete ${garmentName(item)}?`,
      'It will be deleted from your wardrobe, together with its photo.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            deleteGarment.mutate(item.id, {
              onSuccess: () => navigation.goBack(),
            }),
        },
      ],
    );
  };
  const statusLabel = STATUS_LABELS[item.status];

  return (
    <Screen>
      <ScreenHeader title="Garment" onBack={navigation.goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <GarmentImage garment={item} size="full" shape="portrait" />

        <View style={styles.heading}>
          <Text style={styles.name} accessibilityRole="header">
            {garmentName(item)}
          </Text>
          <Pressable
            onPress={() => toggleFavorite.mutate(item)}
            disabled={toggleFavorite.isPending}
            accessibilityRole="button"
            accessibilityLabel={
              item.isFavorite ? 'Remove from favourites' : 'Add to favourites'
            }
            accessibilityState={{ selected: item.isFavorite }}
            hitSlop={spacing.sm}
            style={styles.favourite}
          >
            <Heart
              color={colours.text}
              fill={item.isFavorite ? colours.text : 'none'}
              size={HEART_SIZE}
              strokeWidth={HEART_STROKE}
            />
          </Pressable>
        </View>

        <View style={styles.badges}>
          <Badge label={categoryLabel(item.category)} tone="neutral" />
          {item.style ? (
            <Badge label={STYLE_LABELS[item.style]} tone="neutral" />
          ) : null}
          <Badge label={GARMENT_PLACEHOLDERS.season} tone="neutral" />
          {statusLabel ? (
            <Badge
              label={statusLabel}
              tone={item.status === 'FAILED' ? 'error' : 'primary'}
            />
          ) : null}
        </View>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {toggleFavorite.isError || deleteGarment.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {describeWardrobeError(toggleFavorite.error ?? deleteGarment.error)}
          </Text>
        ) : null}

        <Card style={styles.facts}>
          <Fact label="Colour">
            {item.primaryColor ? (
              <>
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: item.primaryColor },
                  ]}
                />
                <Text style={styles.factText}>
                  {item.primaryColor.toUpperCase()}
                </Text>
              </>
            ) : (
              <Text style={styles.factText}>Not detected yet</Text>
            )}
          </Fact>
          <Fact label="Fabric">
            <Text style={styles.factText}>{GARMENT_PLACEHOLDERS.fabric}</Text>
          </Fact>
          <Fact label="Worn">
            <Text style={styles.factText}>{wearSummary(item.wearCount)}</Text>
          </Fact>
          <Fact label="Last worn">
            <Text style={styles.factText}>{formatDate(item.lastWornAt)}</Text>
          </Fact>
          <Fact label="Added">
            <Text style={styles.factText}>{GARMENT_PLACEHOLDERS.added}</Text>
          </Fact>
        </Card>

        {/* Only once the photo is analysed: the analysis fills in the category and style, and
            would replace what was typed over a half-finished item. */}
        {item.status === 'READY' ? (
          <Button
            title="Edit"
            accessibilityLabel="Edit garment"
            variant="secondary"
            onPress={() =>
              navigation.navigate('EditGarment', { garmentId: item.id })
            }
          />
        ) : null}
        <Button
          title="Delete garment"
          variant="danger"
          onPress={handleConfirmDelete}
          loading={deleteGarment.isPending}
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
    heading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    name: {
      ...typography.h2,
      color: colours.text,
      flex: 1,
    },
    favourite: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badges: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    notice: {
      ...typography.body,
      color: colours.textSecondary,
    },
    error: {
      ...typography.caption,
      color: colours.error,
    },
    facts: {
      paddingVertical: spacing.xs,
    },
    fact: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 48,
      gap: spacing.md,
    },
    factLabel: {
      ...typography.body,
      color: colours.textSecondary,
    },
    factValue: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flexShrink: 1,
    },
    factText: {
      ...typography.body,
      color: colours.text,
      flexShrink: 1,
      textAlign: 'right',
    },
    swatch: {
      width: SWATCH_SIZE,
      height: SWATCH_SIZE,
      borderRadius: radii.full,
      borderWidth: 1,
      borderColor: colours.border,
    },
  }),
);
