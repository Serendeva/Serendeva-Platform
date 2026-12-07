import type { ArBridge } from './ArBridge';
import {
  ArBridgeError,
  type ArUnsupportedReason,
  type ArUnsubscribe,
} from './types';

const noop = (): void => undefined;

/**
 * The bridge on a device or build with no AR module (Expo Go, iOS until BL-080). It is real behaviour,
 * not a mock: it answers `getAvailability` truthfully and refuses everything else, so the AR screen
 * can show its fallback instead of crashing.
 */
export function createUnsupportedArBridge(
  reason: ArUnsupportedReason,
): ArBridge {
  const refuse = (): Promise<never> =>
    Promise.reject(
      new ArBridgeError('UNSUPPORTED', `AR is not available here (${reason}).`),
    );

  return {
    View: (): null => null,
    getAvailability: () => Promise.resolve({ isSupported: false, reason }),
    startSession: refuse,
    pauseSession: refuse,
    resumeSession: refuse,
    stopSession: refuse,
    loadModel: refuse,
    unloadModel: refuse,
    placeModel: refuse,
    updateNode: refuse,
    removeNode: refuse,
    subscribe: (): ArUnsubscribe => noop,
  };
}
