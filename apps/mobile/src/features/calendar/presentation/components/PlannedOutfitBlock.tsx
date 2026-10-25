import type { ReactElement } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  fonts,
  makeStyles,
  radii,
  spacing,
  typography,
} from '../../../../design-system';
import type { PlannedOutfit } from '../../domain/entities/CalendarEvent';

interface PlannedOutfitBlockProps {
  readonly plan: PlannedOutfit;
  /** The event's title, so each button says which event it is for. */
  readonly eventTitle: string;
  /** "For Saturday 8 November": shown when the plan is for another day than the card's. */
  readonly caption: string | null;
  readonly onChange: () => void;
  readonly onRemove: () => void;
  /** True while this plan is being taken off. */
  readonly isRemoving: boolean;
}

const PREVIEW = { width: 48, height: 60 } as const;

/** The outfit planned for an event: its picture and name, and the ways to change or remove it. */
export function PlannedOutfitBlock({
  plan,
  eventTitle,
  caption,
  onChange,
  onRemove,
  isRemoving,
}: PlannedOutfitBlockProps): ReactElement {
  const styles = useStyles();
  return (
    <View style={styles.block}>
      <View
        accessible
        accessibilityLabel={`Planned outfit: ${plan.name ?? 'Suggested look'}`}
        style={styles.planned}
      >
        <View style={styles.preview}>
          {plan.previewUrl ? (
            <Image
              source={{ uri: plan.previewUrl }}
              style={styles.previewImage}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          ) : null}
        </View>
        <View style={styles.text}>
          <Text style={styles.name}>{plan.name ?? 'Suggested look'}</Text>
          <Badge label="Planned" />
          {caption ? <Text style={styles.caption}>{caption}</Text> : null}
        </View>
      </View>
      <View style={styles.actions}>
        <Button
          title="Change"
          variant="ghost"
          size="sm"
          accessibilityLabel={`Change outfit for ${eventTitle}`}
          onPress={onChange}
          disabled={isRemoving}
        />
        <Button
          title="Remove"
          variant="ghost"
          size="sm"
          accessibilityLabel={`Remove outfit from ${eventTitle}`}
          onPress={onRemove}
          loading={isRemoving}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    block: {
      gap: spacing.sm,
    },
    planned: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    preview: {
      ...PREVIEW,
      borderRadius: radii.md,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    previewImage: {
      width: '100%',
      height: '100%',
    },
    text: {
      flex: 1,
      gap: spacing.xs,
    },
    name: {
      ...typography.body,
      fontFamily: fonts.semiBold,
      color: colours.text,
    },
    caption: {
      ...typography.caption,
      color: colours.textSecondary,
    },
    // The ghost buttons grow their touch area by 4 pt above and below: the gap keeps them apart.
    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: spacing.sm,
      paddingVertical: spacing.xs,
    },
  }),
);
