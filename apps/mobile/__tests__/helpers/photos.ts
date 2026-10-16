import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { localFiles } from './files';

export const PREPARED_URI = 'file:///cache/prepared.jpg';

/** The next photo the picker hands back (from either source), at the given size. */
export function pickerReturns(
  width: number,
  height: number,
  uri = 'file:///photo.heic',
): void {
  const result = { canceled: false, assets: [{ uri, width, height }] };
  jest
    .mocked(ImagePicker.launchImageLibraryAsync)
    .mockResolvedValue(result as never);
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue(result as never);
}

export function pickerCancels(): void {
  const result = { canceled: true, assets: null };
  jest
    .mocked(ImagePicker.launchImageLibraryAsync)
    .mockResolvedValue(result as never);
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue(result as never);
}

export function cameraPermission(granted: boolean, canAskAgain = true): void {
  const response = {
    granted,
    canAskAgain,
    status: granted ? 'granted' : 'denied',
  };
  jest
    .mocked(ImagePicker.getCameraPermissionsAsync)
    .mockResolvedValue(response as never);
  jest
    .mocked(ImagePicker.requestCameraPermissionsAsync)
    .mockResolvedValue(response as never);
}

export interface FakeManipulator {
  readonly resize: jest.Mock;
  readonly saveAsync: jest.Mock;
}

/**
 * A resizer that reports the size it was asked for (or the original size when not resized)
 * and saves to PREPARED_URI. Returns its spies.
 */
export function fakeManipulator(
  originalWidth: number,
  originalHeight: number,
): FakeManipulator {
  let size = { width: originalWidth, height: originalHeight };
  // Each save writes a real (fake) file, so tests can check it is deleted afterwards.
  let saves = 0;
  const saveAsync = jest.fn(async () => {
    const uri =
      saves++ === 0
        ? PREPARED_URI
        : PREPARED_URI.replace('.jpg', `-${saves}.jpg`);
    localFiles().add(uri);
    return { uri, ...size };
  });
  const context: { resize: jest.Mock; renderAsync: jest.Mock } = {
    resize: jest.fn((next: { width: number; height: number }) => {
      size = next;
      return context;
    }),
    renderAsync: jest.fn(async () => ({ saveAsync })),
  };
  jest.mocked(ImageManipulator.manipulate).mockReturnValue(context as never);
  return { resize: context.resize, saveAsync };
}
