export interface NativeBridgeResult {
  readonly status: string;
  readonly error?: string;
}

export interface NativeModule {
  startTracking?: (...args: unknown[]) => Promise<NativeBridgeResult>;
  stopTracking?: () => void;
  captureImage?: () => Promise<NativeBridgeResult>;
  triggerHaptic?: (type: string) => Promise<NativeBridgeResult>;
  processPayment?: (data: unknown) => Promise<NativeBridgeResult>;
}
