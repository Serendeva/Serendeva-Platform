import {
  Component,
  useCallback,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { tryOnModelCache } from '../../../../core/capabilities/models/avatarModelCache';
import {
  AvatarScene,
  type AvatarRotation,
} from '../../../../core/capabilities/models/ModelScene';
import { ROTATION_PER_PIXEL } from '../../../../core/capabilities/models/modelFit';
import {
  Button,
  makeStyles,
  radii,
  spacing,
  typography,
  useTheme,
} from '../../../../design-system';
import { GetTryOnSceneUseCase } from '../../domain/usecases/GetTryOnSceneUseCase';
import { useTryOn } from '../hooks/useTryOn';

const getScene = new GetTryOnSceneUseCase((key, url) =>
  tryOnModelCache.fileForModel(key, url),
);
const TURN_STEP = Math.PI / 4;

class SceneBoundary extends Component<
  { readonly children: ReactNode; readonly fallback: ReactNode },
  { readonly hasFailed: boolean }
> {
  state = { hasFailed: false };
  static getDerivedStateFromError(): { hasFailed: boolean } {
    return { hasFailed: true };
  }
  render(): ReactNode {
    return this.state.hasFailed ? this.props.fallback : this.props.children;
  }
}

function SceneModel({
  url,
  name,
  onRetry,
}: {
  readonly url: string;
  readonly name: string;
  readonly onRetry: () => void;
}): ReactElement {
  const styles = useStyles();
  const { colours } = useTheme();
  const viewerId = useId();
  const model = useQuery({
    queryKey: ['try-on', 'scene-file', viewerId, url],
    queryFn: () => getScene.execute(url),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });
  // Manual rotation works with reduced motion and never starts an idle animation.
  const rotation = useRef<AvatarRotation>({ target: 0, idle: false });
  const start = useRef({ x: 0, y: 0, rotation: 0 });
  const [isReady, setIsReady] = useState(false);
  const handleReady = useCallback(() => setIsReady(true), []);
  const fallback = (
    <View style={styles.stack}>
      <Text style={styles.message}>Couldn’t load the 3D look.</Text>
      <Button title="Retry 3D view" variant="secondary" onPress={onRetry} />
    </View>
  );
  if (model.isError) return fallback;
  return (
    <View style={styles.stack}>
      {model.data ? (
        <SceneBoundary fallback={fallback}>
          <View style={styles.stage}>
            <View
              style={styles.fill}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${name} in 3D. Drag sideways to turn it.`}
              onTouchStart={(event: GestureResponderEvent) => {
                start.current = {
                  x: event.nativeEvent.pageX,
                  y: event.nativeEvent.pageY,
                  rotation: rotation.current.target,
                };
              }}
              onMoveShouldSetResponder={(event: GestureResponderEvent) => {
                const dx = event.nativeEvent.pageX - start.current.x;
                return (
                  Math.abs(dx) > 6 &&
                  Math.abs(dx) >
                    Math.abs(event.nativeEvent.pageY - start.current.y)
                );
              }}
              onResponderMove={(event: GestureResponderEvent) => {
                rotation.current.target =
                  start.current.rotation +
                  (event.nativeEvent.pageX - start.current.x) *
                    ROTATION_PER_PIXEL;
              }}
              onResponderTerminationRequest={() => false}
            >
              <AvatarScene
                modelUri={model.data}
                rotation={rotation}
                onReady={handleReady}
              />
            </View>
            {!isReady ? (
              <ActivityIndicator
                style={StyleSheet.absoluteFill}
                color={colours.primary}
                accessibilityLabel="Loading 3D look"
              />
            ) : null}
          </View>
          <Button
            title="Rotate outfit left"
            variant="secondary"
            onPress={() => {
              rotation.current.target -= TURN_STEP;
            }}
          />
          <Button
            title="Rotate outfit right"
            variant="secondary"
            onPress={() => {
              rotation.current.target += TURN_STEP;
            }}
          />
        </SceneBoundary>
      ) : (
        <ActivityIndicator
          color={colours.primary}
          accessibilityLabel="Downloading 3D look"
        />
      )}
    </View>
  );
}

/** Opt-in full scene: a separate render leaves the completed picture available throughout. */
export function TryOnScene({
  outfitId,
  name,
}: {
  readonly outfitId: string;
  readonly name: string;
}): ReactElement {
  const styles = useStyles();
  const { state, start, checkAgain } = useTryOn(outfitId, 'BOTH');
  const [isShowing, setIsShowing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const handleStart = (): void => {
    setAttempt(current => current + 1);
    setIsShowing(true);
    start();
  };
  const isBusy = state.status === 'requesting' || state.status === 'rendering';
  return (
    <View style={styles.stack}>
      <Button
        title="View in 3D"
        variant="secondary"
        disabled={isBusy}
        loading={state.status === 'requesting'}
        onPress={handleStart}
      />
      {state.status === 'rendering' ? (
        <>
          <Text style={styles.message} accessibilityLiveRegion="polite">
            Preparing your 3D look
          </Text>
          <Button
            title="Check 3D progress"
            variant="secondary"
            onPress={checkAgain}
          />
        </>
      ) : null}
      {isShowing ? (
        <>
          {state.status === 'failed' ? (
            <>
              <Text style={styles.message} accessibilityRole="alert">
                {state.message}
              </Text>
              <Button
                title="Retry 3D view"
                variant="secondary"
                onPress={handleStart}
              />
            </>
          ) : null}
          {state.status === 'ready' ? (
            state.result.sceneUrl ? (
              <SceneModel
                key={`${attempt}:${state.result.sceneUrl}`}
                url={state.result.sceneUrl}
                name={name}
                onRetry={handleStart}
              />
            ) : (
              <Text style={styles.message}>
                A 3D view isn’t available for this look.
              </Text>
            )
          ) : null}
          <Button
            title="Show preview"
            variant="ghost"
            onPress={() => setIsShowing(false)}
          />
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colours =>
  StyleSheet.create({
    stack: { gap: spacing.md },
    message: { ...typography.body, color: colours.textSecondary },
    stage: {
      width: '100%',
      aspectRatio: 3 / 4,
      borderRadius: radii.lg,
      overflow: 'hidden',
      backgroundColor: colours.surfaceMuted,
    },
    fill: { flex: 1 },
  }),
);
