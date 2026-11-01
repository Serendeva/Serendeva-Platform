/** Height, in scene units, the avatar is scaled to — the camera is placed to frame exactly this. */
export const AVATAR_HEIGHT = 2;

export interface Bounds {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
}

export interface Fit {
  readonly scale: number;
  /** Translation applied after scaling, so the model's centre sits at the origin. */
  readonly position: readonly [number, number, number];
}

/**
 * Scale and offset that make any model AVATAR_HEIGHT tall and centred on the origin, so the
 * camera frames it the same way whatever units or origin the worker exported it with.
 */
export function fitToView(bounds: Bounds): Fit {
  const height = bounds.max.y - bounds.min.y;
  const scale =
    height > 0 && Number.isFinite(height) ? AVATAR_HEIGHT / height : 1;
  const centre = {
    x: (bounds.min.x + bounds.max.x) / 2,
    y: (bounds.min.y + bounds.max.y) / 2,
    z: (bounds.min.z + bounds.max.z) / 2,
  };
  return {
    scale,
    position: [-centre.x * scale, -centre.y * scale, -centre.z * scale],
  };
}

/** Radians per pixel dragged: a full-width drag on a phone turns the avatar about half a turn. */
export const ROTATION_PER_PIXEL = 0.008;

/** Moves `current` part of the way to `target` — call once per frame for a smooth follow. */
export function approach(
  current: number,
  target: number,
  factor = 0.15,
): number {
  return current + (target - current) * factor;
}
