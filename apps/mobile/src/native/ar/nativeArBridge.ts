import type { ComponentType } from 'react';
import type { ArBridge, ArNativeModule, ArViewProps } from './ArBridge';
import {
  AR_ERROR_CODES,
  ArBridgeError,
  type ArBridgeEventName,
  type ArBridgeEvents,
  type ArErrorCode,
} from './types';

function isArErrorCode(value: unknown): value is ArErrorCode {
  return AR_ERROR_CODES.some(code => code === value);
}

/** Native modules reject with a coded error; keep the code if it is ours, else call it `SESSION_FAILED`. */
export function toArBridgeError(error: unknown): ArBridgeError {
  if (error instanceof ArBridgeError) return error;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? error.code
      : undefined;
  const message = error instanceof Error ? error.message : 'AR call failed.';
  return new ArBridgeError(
    isArErrorCode(code) ? code : 'SESSION_FAILED',
    message,
  );
}

async function guarded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toArBridgeError(error);
  }
}

/** Wraps the native `ArTryOn` module as an `ArBridge`. The view is created on first use, not at import. */
export function createNativeArBridge(
  nativeModule: ArNativeModule,
  createView: () => ComponentType<ArViewProps>,
): ArBridge {
  let view: ComponentType<ArViewProps> | null = null;

  return {
    get View(): ComponentType<ArViewProps> {
      view ??= createView();
      return view;
    },
    getAvailability: () => guarded(() => nativeModule.getAvailability()),
    startSession: options => guarded(() => nativeModule.startSession(options)),
    pauseSession: () => guarded(() => nativeModule.pauseSession()),
    resumeSession: () => guarded(() => nativeModule.resumeSession()),
    stopSession: () => guarded(() => nativeModule.stopSession()),
    loadModel: source => guarded(() => nativeModule.loadModel(source)),
    unloadModel: modelId => guarded(() => nativeModule.unloadModel(modelId)),
    placeModel: request => guarded(() => nativeModule.placeModel(request)),
    updateNode: (nodeId, update) =>
      guarded(() => nativeModule.updateNode(nodeId, update)),
    removeNode: nodeId => guarded(() => nativeModule.removeNode(nodeId)),
    subscribe: <E extends ArBridgeEventName>(
      event: E,
      listener: (payload: ArBridgeEvents[E]) => void,
    ) => {
      const subscription = nativeModule.addListener(event, listener);
      return (): void => subscription.remove();
    },
  };
}
