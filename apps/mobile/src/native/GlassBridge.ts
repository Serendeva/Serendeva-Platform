import { NativeModules } from 'react-native';
import type { NativeBridgeResult } from './types';

const { GlassModule } = NativeModules;

export const GlassBridge = {
  applyEffect: async (imageUri: string): Promise<NativeBridgeResult> => {
    if (GlassModule?.applyEffect) {
      return GlassModule.applyEffect(imageUri);
    }
    return { status: 'unavailable' };
  },
};
