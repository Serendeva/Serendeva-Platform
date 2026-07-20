import { NativeModules } from 'react-native';
import type { NativeBridgeResult } from './types';

const { CameraModule } = NativeModules;

export const CameraBridge = {
  captureImage: async (): Promise<NativeBridgeResult> => {
    if (CameraModule?.captureImage) {
      return CameraModule.captureImage();
    }
    return { status: 'unavailable' };
  },
};
