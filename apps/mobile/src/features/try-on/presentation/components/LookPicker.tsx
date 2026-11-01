import type { ReactElement } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  makeStyles,
  radii,
  spacing,
  typography,
} from '../../../../design-system';
import { GarmentImage, garmentName, type Garment } from '../../../wardrobe';

interface LookPickerProps {
  readonly garments: readonly Garment[];
  readonly selectedIds: ReadonlySet<string>;
  readonly onToggle: (garment: Garment) => void;
}

const TILE = 88;

/** A sideways strip of the wardrobe's ready garments to build a look from. */
export function LookPicker({
  garments,
  selectedIds,
  onToggle,
}: LookPickerProps): ReactElement {
  const styles = useStyles();
  return (
    <FlatList
      horizontal
      data={garments}
      keyExtractor={garment => garment.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      renderItem={({ item }) => {
        const selected = selectedIds.has(item.id);
        return (
          <Pressable
            onPress={() => onToggle(item)}
            accessibilityRole="button"
            accessibilityLabel={garmentName(item)}
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <View style={[styles.image, selected && styles.imageSelected]}>
              <GarmentImage garment={item} />
            </View>
            <Text style={styles.name} numberOfLines={1}>
              {garmentName(item)}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    strip: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    tile: {
      width: TILE,
      gap: spacing.xs,
    },
    pressed: {
      opacity: 0.7,
    },
    image: {
      borderRadius: radii.md,
      borderWidth: 2,
      borderColor: 'transparent',
      overflow: 'hidden',
    },
    imageSelected: {
      borderColor: colours.primary,
    },
    name: {
      ...typography.caption,
      color: colours.textSecondary,
    },
  }),
);
