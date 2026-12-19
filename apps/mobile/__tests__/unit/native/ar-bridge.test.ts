import type { ComponentType } from 'react';
import {
  AR_BODY_REGIONS,
  AR_BRIDGE_VERSION,
  AR_ERROR_CODES,
  AR_NATIVE_MODULE_NAME,
  AR_UNSUPPORTED_REASONS,
  ArBridgeError,
  getArBridge,
  resolveArBridge,
  type ArBridgeEvents,
  type ArNativeModule,
  type ArViewProps,
} from '../../../src/native/ar';

const NODE = {
  nodeId: 'n1',
  modelId: 'm1',
  anchorKind: 'PLANE',
  pose: {
    position: { x: 0, y: 0, z: -1 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
  },
  uniformScale: 1,
} as const;

function fakeModule(overrides: Partial<ArNativeModule> = {}): ArNativeModule {
  return {
    bridgeVersion: AR_BRIDGE_VERSION,
    getAvailability: jest.fn().mockResolvedValue({
      isSupported: true,
      capabilities: {
        canPlaceOnPlane: true,
        canAnchorToBody: false,
        maxLoadedModels: 4,
      },
    }),
    startSession: jest.fn().mockResolvedValue(undefined),
    pauseSession: jest.fn().mockResolvedValue(undefined),
    resumeSession: jest.fn().mockResolvedValue(undefined),
    stopSession: jest.fn().mockResolvedValue(undefined),
    loadModel: jest
      .fn()
      .mockResolvedValue({ modelId: 'm1', size: { x: 0.5, y: 0.7, z: 0.2 } }),
    unloadModel: jest.fn().mockResolvedValue(undefined),
    placeModel: jest.fn().mockResolvedValue(NODE),
    updateNode: jest.fn().mockResolvedValue(NODE),
    removeNode: jest.fn().mockResolvedValue(undefined),
    addListener: jest.fn().mockReturnValue({ remove: jest.fn() }),
    ...overrides,
  };
}

const StubView: ComponentType<ArViewProps> = () => null;

describe('the AR bridge contract', () => {
  // These lists are what the Android module, the iOS module and the AR screen are written against.
  // A failing line here means the contract changed: bump AR_BRIDGE_VERSION and update docs/AR_BRIDGE.md.
  it('should keep version 1 and its fixed names', () => {
    expect(AR_BRIDGE_VERSION).toBe(1);
    expect(AR_NATIVE_MODULE_NAME).toBe('ArTryOn');
    expect([...AR_BODY_REGIONS]).toEqual(['TORSO', 'LEGS', 'FULL_BODY']);
    expect([...AR_UNSUPPORTED_REASONS]).toEqual([
      'MODULE_MISSING',
      'VERSION_MISMATCH',
      'DEVICE_UNSUPPORTED',
      'SERVICES_NOT_INSTALLED',
      'SERVICES_UPDATE_REQUIRED',
    ]);
    expect([...AR_ERROR_CODES]).toEqual([
      'UNSUPPORTED',
      'SESSION_NOT_STARTED',
      'SESSION_ALREADY_STARTED',
      'VIEW_NOT_MOUNTED',
      'CAMERA_PERMISSION_DENIED',
      'CAMERA_UNAVAILABLE',
      'MODEL_LOAD_FAILED',
      'MODEL_LIMIT_REACHED',
      'MODEL_NOT_LOADED',
      'NODE_NOT_FOUND',
      'NO_SURFACE_FOUND',
      'BODY_ANCHOR_UNSUPPORTED',
      'SESSION_FAILED',
    ]);
  });
});

describe('choosing the bridge', () => {
  it('should be unsupported with MODULE_MISSING when the build has no AR module', async () => {
    const bridge = resolveArBridge(null, () => StubView);

    await expect(bridge.getAvailability()).resolves.toEqual({
      isSupported: false,
      reason: 'MODULE_MISSING',
    });
  });

  it('should refuse every call of the unsupported bridge with UNSUPPORTED', async () => {
    const bridge = resolveArBridge(null, () => StubView);

    await expect(bridge.startSession()).rejects.toMatchObject({
      name: 'ArBridgeError',
      code: 'UNSUPPORTED',
    });
    await expect(
      bridge.loadModel({ modelId: 'm1', uri: 'file:///m1.glb' }),
    ).rejects.toBeInstanceOf(ArBridgeError);
    expect(() => bridge.subscribe('frameStats', jest.fn())()).not.toThrow();
  });

  it('should be unsupported with VERSION_MISMATCH when the module speaks another version', async () => {
    const createView = jest.fn(() => StubView);
    const bridge = resolveArBridge(
      fakeModule({ bridgeVersion: AR_BRIDGE_VERSION + 1 }),
      createView,
    );

    await expect(bridge.getAvailability()).resolves.toEqual({
      isSupported: false,
      reason: 'VERSION_MISMATCH',
    });
    expect(createView).not.toHaveBeenCalled();
  });

  it('should be unsupported in the test environment, which has no AR module', async () => {
    const bridge = getArBridge();

    expect(await bridge.getAvailability()).toEqual({
      isSupported: false,
      reason: 'MODULE_MISSING',
    });
    expect(getArBridge()).toBe(bridge);
  });
});

describe('the native bridge', () => {
  it('should pass calls to the module and return what it answers', async () => {
    const module = fakeModule();
    const bridge = resolveArBridge(module, () => StubView);

    expect(await bridge.getAvailability()).toMatchObject({ isSupported: true });
    await bridge.startSession({ frameStatsIntervalMs: 1000 });
    expect(module.startSession).toHaveBeenCalledWith({
      frameStatsIntervalMs: 1000,
    });
    expect(
      await bridge.loadModel({ modelId: 'm1', uri: 'file:///m1.glb' }),
    ).toEqual({ modelId: 'm1', size: { x: 0.5, y: 0.7, z: 0.2 } });
    const placed = await bridge.placeModel({
      modelId: 'm1',
      anchor: { kind: 'PLANE', screenPoint: { x: 0.5, y: 0.6 } },
    });
    expect(placed.nodeId).toBe('n1');
    expect(module.placeModel).toHaveBeenCalledWith({
      modelId: 'm1',
      anchor: { kind: 'PLANE', screenPoint: { x: 0.5, y: 0.6 } },
    });
  });

  it('should create the view once, and only when it is first read', () => {
    const createView = jest.fn(() => StubView);
    const bridge = resolveArBridge(fakeModule(), createView);
    expect(createView).not.toHaveBeenCalled();

    expect(bridge.View).toBe(StubView);
    expect(bridge.View).toBe(StubView);
    expect(createView).toHaveBeenCalledTimes(1);
  });

  it('should keep a native error code that belongs to the contract', async () => {
    const bridge = resolveArBridge(
      fakeModule({
        placeModel: jest
          .fn()
          .mockRejectedValue(
            Object.assign(new Error('no plane'), { code: 'NO_SURFACE_FOUND' }),
          ),
      }),
      () => StubView,
    );

    await expect(
      bridge.placeModel({
        modelId: 'm1',
        anchor: { kind: 'PLANE', screenPoint: { x: 0, y: 0 } },
      }),
    ).rejects.toMatchObject({ code: 'NO_SURFACE_FOUND', message: 'no plane' });
  });

  it.each([
    [
      'a code the contract does not list',
      { code: 'ERR_SOMETHING', message: 'x' },
    ],
    ['an error with no code', new Error('boom')],
    ['a value that is not an error', 'boom'],
  ])('should report %s as SESSION_FAILED', async (_name, rejection) => {
    const bridge = resolveArBridge(
      fakeModule({ stopSession: jest.fn().mockRejectedValue(rejection) }),
      () => StubView,
    );

    await expect(bridge.stopSession()).rejects.toMatchObject({
      name: 'ArBridgeError',
      code: 'SESSION_FAILED',
    });
  });

  it('should deliver events to the listener and stop when unsubscribed', () => {
    const remove = jest.fn();
    let deliver: ((payload: ArBridgeEvents['frameStats']) => void) | undefined;
    const module = fakeModule({
      addListener: jest.fn((_event, listener) => {
        deliver = listener as typeof deliver;
        return { remove };
      }) as ArNativeModule['addListener'],
    });
    const listener = jest.fn();

    const unsubscribe = resolveArBridge(module, () => StubView).subscribe(
      'frameStats',
      listener,
    );
    deliver?.({ framesPerSecond: 59, droppedFrames: 1, windowMs: 1000 });

    expect(module.addListener).toHaveBeenCalledWith(
      'frameStats',
      expect.any(Function),
    );
    expect(listener).toHaveBeenCalledWith({
      framesPerSecond: 59,
      droppedFrames: 1,
      windowMs: 1000,
    });
    unsubscribe();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
