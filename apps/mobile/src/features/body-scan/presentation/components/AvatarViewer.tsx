import {
  Component,
  useCallback,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import {
  Button,
  makeStyles,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import type { Avatar } from '../../domain/entities/Avatar';
import { useAvatarModel } from '../hooks/useAvatar';
import { ROTATION_PER_PIXEL } from '../utils/modelFit';
import { AvatarScene, type AvatarRotation } from './AvatarScene';

interface AvatarViewerProps {
  readonly avatar: Avatar;
}

/** Catches a model that will not parse or a GPU context that will not start. */
class SceneBoundary extends Component<
  { readonly fallback: ReactNode; readonly children: ReactNode },
  { readonly failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * The avatar in 3D: downloads its model once, then shows it turning slowly; drag sideways to
 * turn it yourself. Falls back to the still thumbnail if 3D cannot be shown on this device.
 */
export function AvatarViewer({ avatar }: AvatarViewerProps): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const model = useAvatarModel(avatar);
  const rotation = useRef<AvatarRotation>({ target: 0, idle: true });
  const dragStart = useRef(0);
  const touchStart = useRef({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);

  // Plain touch-responder props rather than a gesture-handler object: the drag only claims
  // the touch once it is clearly sideways, so the surrounding ScrollView keeps vertical scrolling.
  const onTouchStart = (event: GestureResponderEvent) => {
    touchStart.current = {
      x: event.nativeEvent.pageX,
      y: event.nativeEvent.pageY,
    };
    dragStart.current = rotation.current.target;
  };
  const isSidewaysDrag = (event: GestureResponderEvent) => {
    const dx = event.nativeEvent.pageX - touchStart.current.x;
    const dy = event.nativeEvent.pageY - touchStart.current.y;
    return Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy);
  };
  const onDragStart = () => {
    rotation.current.idle = false;
  };
  const onDrag = (event: GestureResponderEvent) => {
    const dx = event.nativeEvent.pageX - touchStart.current.x;
    rotation.current.target = dragStart.current + dx * ROTATION_PER_PIXEL;
  };

  const still = avatar.thumbnailUrl ? (
    <Image
      source={{ uri: avatar.thumbnailUrl }}
      style={styles.fill}
      resizeMode="contain"
      accessibilityLabel="Your avatar"
    />
  ) : (
    <Text style={styles.message}>
      Your avatar can’t be shown in 3D on this device.
    </Text>
  );

  if (model.isError) {
    return (
      <View style={[styles.frame, styles.centred]}>
        <Text style={styles.message}>Couldn’t load your avatar.</Text>
        <Button
          title="Try again"
          variant="secondary"
          size="sm"
          onPress={() => void model.refetch()}
        />
      </View>
    );
  }

  return (
    <View style={styles.frame}>
      {model.data ? (
        <SceneBoundary fallback={still}>
          <View
            style={styles.fill}
            accessible
            accessibilityRole="image"
            accessibilityLabel="Your avatar in 3D. Drag sideways to turn it."
            onTouchStart={onTouchStart}
            onMoveShouldSetResponder={isSidewaysDrag}
            onResponderGrant={onDragStart}
            onResponderMove={onDrag}
            // Keep the drag once started, even if the finger drifts vertically.
            onResponderTerminationRequest={() => false}
          >
            <AvatarScene
              modelUri={model.data}
              rotation={rotation}
              onReady={markReady}
            />
          </View>
        </SceneBoundary>
      ) : null}
      {!model.data || !ready ? (
        <View
          style={[StyleSheet.absoluteFill, styles.centred]}
          pointerEvents="none"
        >
          <ActivityIndicator
            color={colours.primary}
            accessibilityLabel="Loading your avatar"
          />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    // Fills the stage (`AvatarStage`), which owns the 3:4 frame, its radius and its background.
    frame: {
      flex: 1,
    },
    fill: {
      flex: 1,
    },
    centred: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
      padding: spacing.lg,
    },
    message: {
      ...typography.body,
      color: colours.textSecondary,
      textAlign: 'center',
    },
  }),
);
