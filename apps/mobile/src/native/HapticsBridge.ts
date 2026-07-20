import { NativeModules } from 'react-native';
import type { NativeBridgeResult } from './types';

const { HapticsModule } = NativeModules;

export const HapticsBridge = {
  triggerHaptic: async (type: string): Promise<NativeBridgeResult> => {
    if (HapticsModule?.triggerHaptic) {
      return HapticsModule.triggerHaptic(type);
    }
    return { status: 'unavailable' };
  },
};
