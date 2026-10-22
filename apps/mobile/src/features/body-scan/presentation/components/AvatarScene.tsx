import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  type RefObject,
  type ReactElement,
} from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber/native';
import { Box3, type Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { approach, AVATAR_HEIGHT, fitToView } from '../utils/modelFit';

/** Where the drag asks the avatar to face. Written by the viewer; only ever read here. */
export interface AvatarRotation {
  target: number;
  /** Turn slowly on its own until the person first touches it. */
  idle: boolean;
}

interface AvatarSceneProps {
  /** Local file:// URI of the .glb model. */
  readonly modelUri: string;
  readonly rotation: RefObject<AvatarRotation>;
  /** Called once the model has been parsed and placed. */
  readonly onReady?: () => void;
}

const IDLE_SPIN_PER_SECOND = 0.35;

function AvatarModel({ modelUri, rotation, onReady }: AvatarSceneProps) {
  const gltf = useLoader(GLTFLoader, modelUri);
  const group = useRef<Group>(null);
  // The idle spin is the scene's own; it freezes (rather than resets) when a drag starts,
  // so the avatar never jumps back.
  const spin = useRef(0);

  const fit = useMemo(
    () => fitToView(new Box3().setFromObject(gltf.scene)),
    [gltf],
  );

  useEffect(() => {
    onReady?.();
  }, [gltf, onReady]);

  useFrame((_state, delta) => {
    const node = group.current;
    if (!node) return;
    if (rotation.current.idle) spin.current += IDLE_SPIN_PER_SECOND * delta;
    node.rotation.y = approach(
      node.rotation.y,
      rotation.current.target + spin.current,
    );
  });

  return (
    <group ref={group}>
      <primitive
        object={gltf.scene}
        scale={fit.scale}
        position={fit.position}
      />
    </group>
  );
}

/**
 * The WebGL part of the avatar viewer: camera, lights and the model. Kept apart from the rest
 * of the viewer because it needs a GPU (expo-gl); everything around it is plain React Native.
 */
export function AvatarScene(props: AvatarSceneProps): ReactElement {
  return (
    <Canvas
      camera={{
        position: [0, 0, AVATAR_HEIGHT * 1.6],
        fov: 40,
        near: 0.1,
        far: 50,
      }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[2, 3, 4]} intensity={1.2} />
      <directionalLight position={[-3, 1, -2]} intensity={0.4} />
      <Suspense fallback={null}>
        <AvatarModel {...props} />
      </Suspense>
    </Canvas>
  );
}
