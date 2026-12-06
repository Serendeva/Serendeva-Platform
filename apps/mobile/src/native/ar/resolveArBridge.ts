import type { ComponentType } from 'react';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ArBridge, ArNativeModule, ArViewProps } from './ArBridge';
import { createNativeArBridge } from './nativeArBridge';
import { createUnsupportedArBridge } from './unsupportedArBridge';
import { AR_BRIDGE_VERSION, AR_NATIVE_MODULE_NAME } from './types';

/**
 * Chooses the bridge for what this build contains. No module (Expo Go, a build without it, iOS until
 * BL-080) or a module of another version gives the unsupported bridge; otherwise the native one.
 */
export function resolveArBridge(
  nativeModule: ArNativeModule | null,
  createView: () => ComponentType<ArViewProps>,
): ArBridge {
  if (nativeModule === null) return createUnsupportedArBridge('MODULE_MISSING');
  if (nativeModule.bridgeVersion !== AR_BRIDGE_VERSION) {
    return createUnsupportedArBridge('VERSION_MISMATCH');
  }
  return createNativeArBridge(nativeModule, createView);
}

let cached: ArBridge | null = null;

/** The app's one bridge. Safe to call anywhere, including Expo Go: it never throws for a missing module. */
export function getArBridge(): ArBridge {
  cached ??= resolveArBridge(
    requireOptionalNativeModule<ArNativeModule>(AR_NATIVE_MODULE_NAME),
    () => requireNativeView<ArViewProps>(AR_NATIVE_MODULE_NAME),
  );
  return cached;
}
