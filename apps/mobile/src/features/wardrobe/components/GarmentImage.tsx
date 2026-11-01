import type { ReactElement } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import {
  makeStyles,
  radii,
  typography,
  useTheme,
} from '../../../design-system';
import type { Garment } from '../types';
import { garmentName, readableTextOn } from '../utils/labels';

interface GarmentImageProps {
  readonly garment: Garment;
  /** `thumbnail` for cards and rows; `full` for the detail screen (uses the larger image). */
  readonly size?: 'thumbnail' | 'full';
  /** `portrait` (4:5, the garment whole and centred on `surfaceMuted`) for cards; `square` (default) crops to fill. */
  readonly shape?: 'square' | 'portrait';
  /** Say "Analysing photo…" / "Couldn’t process" under the spinner or mark. Off where a status badge already says it. */
  readonly showStatusText?: boolean;
}

/**
 * The picture of a garment: its photo when there is one, otherwise a swatch of its colour
 * with its initial. A garment still being processed, or one that failed, says so in place
 * of a picture.
 */
export function GarmentImage({
  garment,
  size = 'thumbnail',
  shape = 'square',
  showStatusText = true,
}: GarmentImageProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const portrait = shape === 'portrait';
  const frame = [styles.frame, portrait && styles.portrait];
  const imageUrl =
    size === 'full'
      ? (garment.processedImageUrl ?? garment.thumbnailUrl)
      : (garment.thumbnailUrl ?? garment.processedImageUrl);

  if (garment.status === 'UPLOADING' || garment.status === 'PROCESSING') {
    return (
      <View style={[...frame, styles.neutral]}>
        <ActivityIndicator color={colours.primary} />
        {showStatusText ? (
          <Text style={styles.caption}>Analysing photo…</Text>
        ) : null}
      </View>
    );
  }

  if (garment.status === 'FAILED') {
    return (
      <View style={[...frame, styles.neutral]}>
        <Text style={styles.failed}>!</Text>
        {showStatusText ? (
          <Text style={styles.caption}>Couldn’t process</Text>
        ) : null}
      </View>
    );
  }

  if (imageUrl) {
    return (
      <Image
        source={{ uri: imageUrl }}
        style={frame}
        resizeMode={portrait ? 'contain' : 'cover'}
        accessibilityIgnoresInvertColors
      />
    );
  }

  const background = garment.primaryColor ?? colours.surfaceMuted;
  return (
    <View style={[...frame, { backgroundColor: background }]}>
      <Text
        style={[
          styles.initial,
          size === 'full' && styles.initialLarge,
          {
            color: garment.primaryColor
              ? readableTextOn(garment.primaryColor)
              : colours.textSecondary,
          },
        ]}
      >
        {garmentName(garment).charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    frame: {
      width: '100%',
      aspectRatio: 1,
      borderRadius: radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    portrait: {
      aspectRatio: 4 / 5,
      backgroundColor: colours.surfaceMuted,
    },
    neutral: {
      backgroundColor: colours.surfaceMuted,
      gap: 6,
    },
    caption: {
      ...typography.caption,
      color: colours.textSecondary,
      textAlign: 'center',
    },
    failed: {
      ...typography.h2,
      color: colours.error,
    },
    initial: {
      ...typography.h1,
      opacity: 0.85,
    },
    initialLarge: {
      fontSize: 96,
    },
  }),
);
