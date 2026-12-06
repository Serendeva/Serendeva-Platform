/**
 * The AR bridge contract (BL-079), version 1. Read `docs/AR_BRIDGE.md` before changing anything here:
 * the Android module (BL-078), the iOS module (BL-080) and the AR screen (BL-081) are all written
 * against these types, so a change must be additive or bump `AR_BRIDGE_VERSION`.
 *
 * Conventions every implementation converts to: metres, right-handed, +Y up (the glTF 2.0 convention),
 * quaternions as x, y, z, w. Screen points are fractions of the AR view, origin at its top-left.
 */

/** Both native modules report this number as `bridgeVersion`; the JS side refuses any other. */
export const AR_BRIDGE_VERSION = 1;

/** The name the native module and its view register under (`Name("ArTryOn")` in Kotlin and Swift). */
export const AR_NATIVE_MODULE_NAME = 'ArTryOn';

export interface Vector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Quaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** A position and orientation in the session's world space. */
export interface ArPose {
  readonly position: Vector3;
  readonly rotation: Quaternion;
}

/** A point in the AR view as a fraction of its width and height (both 0 to 1, origin top-left). */
export interface ArScreenPoint {
  readonly x: number;
  readonly y: number;
}

// ---- Availability -------------------------------------------------------------------------------

export const AR_UNSUPPORTED_REASONS = [
  /** Expo Go, or a build that does not include the module (iOS until BL-080). */
  'MODULE_MISSING',
  /** The module reports another `bridgeVersion` than this JS was written for. */
  'VERSION_MISMATCH',
  /** The device cannot run AR. */
  'DEVICE_UNSUPPORTED',
  /** The AR service is not installed (Google Play Services for AR on Android). */
  'SERVICES_NOT_INSTALLED',
  /** The AR service is installed but too old. */
  'SERVICES_UPDATE_REQUIRED',
] as const;
export type ArUnsupportedReason = (typeof AR_UNSUPPORTED_REASONS)[number];

/** What this device can do. A screen reads this instead of assuming; see `docs/AR_BRIDGE.md` §5. */
export interface ArCapabilities {
  /** A model can be placed on a detected horizontal surface (`kind: 'PLANE'`). */
  readonly canPlaceOnPlane: boolean;
  /**
   * A model can follow the user's body (`kind: 'BODY'`). False wherever the platform has no body
   * tracking; ARCore's documented features include none (checked 2026-12-06).
   */
  readonly canAnchorToBody: boolean;
  /** How many models can be loaded at the same time. */
  readonly maxLoadedModels: number;
}

export type ArAvailability =
  | { readonly isSupported: true; readonly capabilities: ArCapabilities }
  | { readonly isSupported: false; readonly reason: ArUnsupportedReason };

// ---- Session ------------------------------------------------------------------------------------

export type ArSessionState =
  'IDLE' | 'STARTING' | 'RUNNING' | 'PAUSED' | 'FAILED';

export type ArTrackingState = 'NOT_TRACKING' | 'LIMITED' | 'TRACKING';

/** Why tracking is not good. The bridge's own set: each module maps its platform's reasons onto it. */
export type ArTrackingReason =
  | 'NONE'
  | 'INITIALIZING'
  | 'EXCESSIVE_MOTION'
  | 'INSUFFICIENT_LIGHT'
  | 'INSUFFICIENT_FEATURES';

export interface ArStartOptions {
  /**
   * Report `frameStats` this often, in milliseconds (at least 250). Omit to report nothing. BL-078's
   * "frame rate recorded" depends on it.
   */
  readonly frameStatsIntervalMs?: number;
}

// ---- Models and nodes ---------------------------------------------------------------------------

/** A garment model on the device. The file is cached locally first (`AvatarModelCache`); no remote URLs. */
export interface ArModelSource {
  /** Chosen by the caller; used to refer to the model afterwards. */
  readonly modelId: string;
  /** Local `file://` URI of a `.glb`. */
  readonly uri: string;
}

export interface ArLoadedModel {
  readonly modelId: string;
  /** Size of the model's bounding box, in metres, before any scale. */
  readonly size: Vector3;
}

export const AR_BODY_REGIONS = ['TORSO', 'LEGS', 'FULL_BODY'] as const;
export type ArBodyRegion = (typeof AR_BODY_REGIONS)[number];

export type ArAnchorRequest =
  | {
      readonly kind: 'PLANE';
      /** Where on the view to look for a surface (the tap). */
      readonly screenPoint: ArScreenPoint;
    }
  | {
      readonly kind: 'BODY';
      readonly region: ArBodyRegion;
    };

export interface ArPlaceRequest {
  readonly modelId: string;
  readonly anchor: ArAnchorRequest;
  /** 1 keeps the model's own size. Defaults to 1. */
  readonly uniformScale?: number;
  /** Turn about the vertical axis, in degrees. Defaults to 0. */
  readonly yawDegrees?: number;
}

export interface ArNode {
  readonly nodeId: string;
  readonly modelId: string;
  readonly anchorKind: ArAnchorRequest['kind'];
  readonly pose: ArPose;
  readonly uniformScale: number;
}

export interface ArNodeUpdate {
  readonly uniformScale?: number;
  readonly yawDegrees?: number;
  readonly isVisible?: boolean;
}

// ---- Events -------------------------------------------------------------------------------------

export interface ArFrameStats {
  readonly framesPerSecond: number;
  /** Frames the renderer missed during the window. */
  readonly droppedFrames: number;
  /** Length of the window these numbers cover. */
  readonly windowMs: number;
}

export interface ArBridgeEvents {
  readonly sessionStateChanged: {
    readonly state: ArSessionState;
    /** Set when `state` is `FAILED`. */
    readonly errorCode: ArErrorCode | null;
  };
  readonly trackingChanged: {
    readonly state: ArTrackingState;
    readonly reason: ArTrackingReason;
  };
  /** The number of horizontal surfaces ARCore or ARKit currently tracks. */
  readonly planesChanged: { readonly planeCount: number };
  readonly frameStats: ArFrameStats;
}
export type ArBridgeEventName = keyof ArBridgeEvents;

/** Stops listening. Safe to call more than once. */
export type ArUnsubscribe = () => void;

// ---- Errors -------------------------------------------------------------------------------------

export const AR_ERROR_CODES = [
  /** No supported AR on this device or build (see `getAvailability`). */
  'UNSUPPORTED',
  /** A call that needs a running session was made without one. */
  'SESSION_NOT_STARTED',
  'SESSION_ALREADY_STARTED',
  /** `startSession` was called before an `ArView` was on screen. */
  'VIEW_NOT_MOUNTED',
  'CAMERA_PERMISSION_DENIED',
  'CAMERA_UNAVAILABLE',
  /** The file is missing, unreadable or not a valid `.glb`. */
  'MODEL_LOAD_FAILED',
  /** More models than `maxLoadedModels`. */
  'MODEL_LIMIT_REACHED',
  'MODEL_NOT_LOADED',
  'NODE_NOT_FOUND',
  /** A plane placement found no surface at that point. */
  'NO_SURFACE_FOUND',
  /** A body placement was asked of a device whose `canAnchorToBody` is false. */
  'BODY_ANCHOR_UNSUPPORTED',
  /** The session stopped on its own, or the platform reported an error not listed here. */
  'SESSION_FAILED',
] as const;
export type ArErrorCode = (typeof AR_ERROR_CODES)[number];

/** What every bridge call rejects with. `code` is stable; `message` is for developers, not users. */
export class ArBridgeError extends Error {
  readonly code: ArErrorCode;

  constructor(code: ArErrorCode, message: string) {
    super(message);
    this.name = 'ArBridgeError';
    this.code = code;
  }
}
