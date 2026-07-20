import { NativeModules } from 'react-native';
import type { NativeBridgeResult } from './types';

const { PaymentsModule } = NativeModules;

export const PaymentsBridge = {
  processPayment: async (data: unknown): Promise<NativeBridgeResult> => {
    if (PaymentsModule?.processPayment) {
      return PaymentsModule.processPayment(data);
    }
    return { status: 'unavailable' };
  },
};
