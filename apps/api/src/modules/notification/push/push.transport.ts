/** What is sent to one phone. `to` is the phone's Expo push token. */
export interface PushEnvelope {
  readonly to: string;
  readonly title: string;
  readonly body: string;
  readonly data: Readonly<Record<string, unknown>>;
}

/** Expo's verdict on one message. `DeviceNotRegistered` means the token is dead for good. */
export interface PushTicket {
  readonly ok: boolean;
  readonly error?: string;
}

export const DEVICE_NOT_REGISTERED = 'DeviceNotRegistered';

/** The port the sender talks to, so tests and development never reach Expo's servers. */
export interface PushTransport {
  /** One ticket per envelope, in order. Rejects when the request as a whole failed. */
  send(envelopes: readonly PushEnvelope[]): Promise<readonly PushTicket[]>;
}

export const PUSH_TRANSPORT = Symbol('PUSH_TRANSPORT');
