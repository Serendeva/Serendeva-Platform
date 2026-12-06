import type { ComponentType } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type {
  ArAvailability,
  ArBridgeEventName,
  ArBridgeEvents,
  ArLoadedModel,
  ArModelSource,
  ArNode,
  ArNodeUpdate,
  ArPlaceRequest,
  ArStartOptions,
  ArUnsubscribe,
} from './types';

export interface ArViewProps {
  readonly style?: StyleProp<ViewStyle>;
}

/**
 * The port the AR screen talks to (BL-081). It never imports a native module itself: `getArBridge()`
 * hands it the real bridge on a device that has the module and a safe stand-in everywhere else.
 *
 * Every method rejects with an `ArBridgeError`. The order of a normal run is in `docs/AR_BRIDGE.md` §3.
 */
export interface ArBridge {
  /** The camera feed and the models, drawn natively. Mount it before `startSession`. */
  readonly View: ComponentType<ArViewProps>;

  /** Never rejects: an unsupported device is an answer, not an error. */
  getAvailability(): Promise<ArAvailability>;

  startSession(options?: ArStartOptions): Promise<void>;
  /** Releases the camera but keeps the models and nodes (the app went to the background). */
  pauseSession(): Promise<void>;
  resumeSession(): Promise<void>;
  /** Releases the camera and drops every model and node. */
  stopSession(): Promise<void>;

  loadModel(source: ArModelSource): Promise<ArLoadedModel>;
  unloadModel(modelId: string): Promise<void>;

  placeModel(request: ArPlaceRequest): Promise<ArNode>;
  updateNode(nodeId: string, update: ArNodeUpdate): Promise<ArNode>;
  removeNode(nodeId: string): Promise<void>;

  subscribe<E extends ArBridgeEventName>(
    event: E,
    listener: (payload: ArBridgeEvents[E]) => void,
  ): ArUnsubscribe;
}

type ArBridgeCalls = Omit<ArBridge, 'View' | 'subscribe'>;

/**
 * What the Kotlin and Swift modules (`ArTryOn`) must expose: the same calls as `ArBridge`, a
 * `bridgeVersion` constant, and Expo's `addListener` for the events. Calls reject with an error
 * whose `code` is one of `AR_ERROR_CODES`; anything else is reported as `SESSION_FAILED`.
 */
export interface ArNativeModule extends ArBridgeCalls {
  readonly bridgeVersion: number;
  addListener<E extends ArBridgeEventName>(
    eventName: E,
    listener: (payload: ArBridgeEvents[E]) => void,
  ): { remove(): void };
}
