import { NativeModules } from 'react-native';

const { BodyScanModule } = NativeModules;

export interface BodyScanBridgeResult {
  readonly status: string;
  readonly measurements?: Record<string, number>;
}

export const BodyScanBridge = {
  startTracking: async (): Promise<BodyScanBridgeResult> => {
    if (BodyScanModule?.startTracking) {
      return BodyScanModule.startTracking();
    }
    return { status: 'unavailable' };
  },

  stopTracking: (): void => {
    BodyScanModule?.stopTracking?.();
  },
};
