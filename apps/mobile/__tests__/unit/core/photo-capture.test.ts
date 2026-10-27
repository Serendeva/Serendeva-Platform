import * as ImagePicker from 'expo-image-picker';
import { localFiles } from '../../helpers/files';
import {
  PhotoError,
  pickPhoto,
  scaleFor,
} from '../../../src/core/capabilities/images/photoCapture';
import {
  PREPARED_URI,
  cameraPermission,
  fakeManipulator,
  pickerCancels,
  pickerReturns,
} from '../../helpers/photos';

describe('scaleFor (fitting a photo to the API limits)', () => {
  it.each([
    ['a 12 MP photo, shrunk to a 2048 px long edge', 4032, 3024, 2048 / 4032],
    ['portrait as well as landscape', 3024, 4032, 2048 / 4032],
    ['a photo already small enough, left alone', 1200, 900, 1],
    ['a photo at the minimum, left alone', 300, 300, 1],
  ])('%s', (_label, width, height, expected) => {
    expect(scaleFor(width, height)).toBeCloseTo(expected);
  });

  it('never shrinks the short side below 300 px', () => {
    // 6000x400 at 2048/6000 would leave a 137 px short side.
    const scale = scaleFor(6000, 400);
    expect(Math.round(400 * scale)).toBe(300);
    expect(Math.round(6000 * scale)).toBeLessThanOrEqual(8192);
  });

  it('rejects a photo under 300 px on a side', () => {
    expect(() => scaleFor(1000, 299)).toThrow(new PhotoError('too_small'));
  });

  it('rejects a panorama that cannot meet both limits at once', () => {
    expect(() => scaleFor(20000, 300)).toThrow(
      new PhotoError('unsupported_shape'),
    );
  });
});

describe('pickPhoto', () => {
  it.each([
    [200, 200, 'too_small'],
    [20000, 300, 'unsupported_shape'],
    [1200, 900, 'unreadable'],
  ] as const)(
    'clears the picker copy when preparation fails (%s x %s)',
    async (width, height, reason) => {
      const original = 'file:///cache/ImagePicker/rejected.heic';
      localFiles().add(original);
      pickerReturns(width, height, original);
      fakeManipulator(width, height).saveAsync.mockRejectedValue(
        new Error('Could not encode'),
      );

      await expect(pickPhoto('library')).rejects.toEqual(
        new PhotoError(reason),
      );
      expect(localFiles().has(original)).toBe(false);
    },
  );

  it('re-encodes a large library photo as a 2048 px JPEG', async () => {
    pickerReturns(4032, 3024, 'file:///IMG_0001.HEIC');
    const manipulator = fakeManipulator(4032, 3024);

    const photo = await pickPhoto('library');

    expect(manipulator.resize).toHaveBeenCalledWith({
      width: 2048,
      height: 1536,
    });
    expect(manipulator.saveAsync).toHaveBeenCalledWith({
      format: 'jpeg',
      compress: 0.8,
    });
    expect(photo).toEqual({
      uri: PREPARED_URI,
      width: 2048,
      height: 1536,
      mimeType: 'image/jpeg',
      fileName: 'garment.jpg',
    });
  });

  it('still re-encodes a small photo (HEIC/PNG become JPEG) without resizing it', async () => {
    pickerReturns(1200, 900);
    const manipulator = fakeManipulator(1200, 900);

    await expect(pickPhoto('library')).resolves.toMatchObject({
      width: 1200,
      height: 900,
    });
    expect(manipulator.resize).not.toHaveBeenCalled();
    expect(manipulator.saveAsync).toHaveBeenCalled();
  });

  it('asks only for images, and does not compress twice', async () => {
    pickerReturns(1200, 900);
    fakeManipulator(1200, 900);

    await pickPhoto('library');

    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['images'], quality: 1 }),
    );
  });

  it('opens the library without a permission prompt (the system picker needs none)', async () => {
    pickerReturns(1200, 900);
    fakeManipulator(1200, 900);

    await pickPhoto('library');

    expect(ImagePicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
  });

  it('resolves null when the person cancels', async () => {
    pickerCancels();
    await expect(pickPhoto('library')).resolves.toBeNull();
  });

  it('rejects a too-small photo before trying to process it', async () => {
    pickerReturns(200, 200);
    const manipulator = fakeManipulator(200, 200);

    await expect(pickPhoto('library')).rejects.toEqual(
      new PhotoError('too_small'),
    );
    expect(manipulator.saveAsync).not.toHaveBeenCalled();
  });

  it('reports a photo that cannot be decoded as unreadable', async () => {
    pickerReturns(1200, 900);
    const manipulator = fakeManipulator(1200, 900);
    manipulator.saveAsync.mockRejectedValue(new Error('decode failed'));

    await expect(pickPhoto('library')).rejects.toEqual(
      new PhotoError('unreadable'),
    );
  });

  describe('camera', () => {
    it('uses an existing permission without prompting again', async () => {
      cameraPermission(true);
      pickerReturns(1200, 900);
      fakeManipulator(1200, 900);

      await expect(pickPhoto('camera')).resolves.not.toBeNull();
      expect(ImagePicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
      expect(ImagePicker.launchCameraAsync).toHaveBeenCalled();
    });

    it('prompts when it may, and stops if the person declines', async () => {
      jest.mocked(ImagePicker.getCameraPermissionsAsync).mockResolvedValue({
        granted: false,
        canAskAgain: true,
        status: 'undetermined',
      } as never);
      jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
        granted: false,
        canAskAgain: false,
        status: 'denied',
      } as never);

      await expect(pickPhoto('camera')).rejects.toEqual(
        new PhotoError('permission_denied'),
      );
      expect(ImagePicker.requestCameraPermissionsAsync).toHaveBeenCalled();
      expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    });

    it('does not prompt again once the person has said no for good', async () => {
      cameraPermission(false, false);

      await expect(pickPhoto('camera')).rejects.toEqual(
        new PhotoError('permission_denied'),
      );
      expect(ImagePicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    });
  });
});

describe('discardLocalFile', () => {
  // Imported here so the module under test uses the jest.setup file-system mock.
  const { discardLocalFile } = jest.requireActual<
    typeof import('../../../src/core/capabilities/images/photoCapture')
  >('../../../src/core/capabilities/images/photoCapture');
  const { localFiles } = jest.requireActual<
    typeof import('../../helpers/files')
  >('../../helpers/files');

  it('deletes a file the app made in its cache', () => {
    localFiles().add('file:///cache/ImagePicker/abc.jpg');
    discardLocalFile('file:///cache/ImagePicker/abc.jpg');
    expect(localFiles().has('file:///cache/ImagePicker/abc.jpg')).toBe(false);
  });

  it('never touches a file outside the app cache, such as a photo in the library', () => {
    localFiles().add('file:///DCIM/Camera/IMG_0001.jpg');
    discardLocalFile('file:///DCIM/Camera/IMG_0001.jpg');
    expect(localFiles().has('file:///DCIM/Camera/IMG_0001.jpg')).toBe(true);
  });

  it('removes the picker’s own copy once the upload-ready JPEG is made', async () => {
    localFiles().add('file:///cache/ImagePicker/original.heic');
    pickerReturns(1200, 900, 'file:///cache/ImagePicker/original.heic');
    fakeManipulator(1200, 900);

    await pickPhoto('library');

    expect(localFiles().has('file:///cache/ImagePicker/original.heic')).toBe(
      false,
    );
    expect(localFiles().has(PREPARED_URI)).toBe(true);
  });
});
