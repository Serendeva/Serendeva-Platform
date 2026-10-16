import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { isApiError } from '../../../core/api/errors';
import type { RootStackParamList } from '../../../core/navigation/RootNavigator';
import {
  Badge,
  Button,
  EmptyState,
  Screen,
  colours,
  radii,
  spacing,
  typography,
} from '../../../design-system';
import { GarmentImage } from '../components/GarmentImage';
import {
  useDeleteGarment,
  useGarment,
  useToggleFavorite,
} from '../hooks/useWardrobe';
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
}) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <View style={styles.factValue}>{children}</View>
    </View>
  );
}

export function GarmentDetailScreen({ route, navigation }: Props) {
  const garment = useGarment(route.params.garmentId);
  const toggleFavorite = useToggleFavorite();
  const deleteGarment = useDeleteGarment();

  if (garment.isPending) {
    return (
      <Screen edges={['bottom']}>
        <View style={styles.centred}>
          <ActivityIndicator
            color={colours.primary}
            accessibilityLabel="Loading item"
          />
        </View>
      </Screen>
    );
  }

  // A failed background refresh (the item is polled while processing) keeps the last data;
  // the error page is only for when there is nothing to show.
  if (!garment.data) {
    const gone = isApiError(garment.error, 'GARMENT_NOT_FOUND');
    return (
      <Screen edges={['bottom']}>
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

  const confirmRemove = () => {
    Alert.alert(
      `Remove ${garmentName(item)}?`,
      'It will be deleted from your wardrobe, together with its photo.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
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
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <GarmentImage garment={item} size="full" />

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
            <Text
              style={[styles.heart, item.isFavorite && styles.heartSelected]}
            >
              {item.isFavorite ? '♥' : '♡'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.badges}>
          <Badge label={categoryLabel(item.category)} tone="neutral" />
          {item.style ? (
            <Badge label={STYLE_LABELS[item.style]} tone="neutral" />
          ) : null}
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

        <View style={styles.facts}>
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
          <Fact label="Worn">
            <Text style={styles.factText}>{wearSummary(item.wearCount)}</Text>
          </Fact>
          <Fact label="Last worn">
            <Text style={styles.factText}>{formatDate(item.lastWornAt)}</Text>
          </Fact>
        </View>

        <Button
          title="Remove from wardrobe"
          variant="secondary"
          onPress={confirmRemove}
          loading={deleteGarment.isPending}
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
  heart: {
    fontSize: 28,
    color: colours.textSecondary,
  },
  heartSelected: {
    color: colours.primary,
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
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colours.border,
    backgroundColor: colours.surface,
    paddingHorizontal: spacing.md,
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
  },
  factText: {
    ...typography.body,
    color: colours.text,
  },
  swatch: {
    width: 20,
    height: 20,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colours.border,
  },
});
