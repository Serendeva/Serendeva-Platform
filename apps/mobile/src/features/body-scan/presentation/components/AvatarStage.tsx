import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Badge, makeStyles, radii, spacing } from '../../../../design-system';
import { isGenerating, type Avatar } from '../../domain/entities/Avatar';
import { AvatarGenerating } from './AvatarStatus';
import { AvatarViewer } from './AvatarViewer';

interface AvatarStageProps {
  readonly avatar: Avatar;
}

/**
 * The calm panel the avatar stands on (DESIGN_SYSTEM.md §7.2): 3:4 on `surfaceMuted`, with its
 * status top-left. Shows the progress while the avatar is being made, the 3D view after.
 */
export function AvatarStage({ avatar }: AvatarStageProps): ReactElement {
  const styles = useStyles();
  const isMaking = isGenerating(avatar);
  return (
    <View style={styles.stage}>
      {isMaking ? <AvatarGenerating /> : <AvatarViewer avatar={avatar} />}
      <View style={styles.status} pointerEvents="none">
        <Badge
          label={isMaking ? 'Making it' : 'Ready'}
          tone={isMaking ? 'neutral' : 'primary'}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    stage: {
      width: '100%',
      aspectRatio: 3 / 4,
      borderRadius: radii.lg,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    status: {
      position: 'absolute',
      top: spacing.md,
      left: spacing.md,
    },
  }),
);
