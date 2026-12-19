import { File } from 'expo-file-system';
import { localFilePart } from '../../../src/core/api/filePart';
import { wardrobeApi } from '../../../src/features/wardrobe/api/wardrobe.api';
import { AvatarRemoteDataSource } from '../../../src/features/body-scan/data/datasources/AvatarRemoteDataSource';
import { call, mockFetch, ok } from '../../helpers/http';

jest.mock('expo-file-system', () => {
  // The real File is native. This stand-in keeps what Expo's fetch needs to encode it: a `bytes`
  // method on a class instance (Expo's multipart encoder checks `'bytes' in part`).
  class File {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    async bytes(): Promise<Uint8Array> {
      return new Uint8Array([1, 2, 3]);
    }
  }
  return { File, Paths: { cache: { uri: 'file:///cache/' } } };
});

/** The parts React Native's FormData holds, in order. */
function partsOf(form: unknown): [string, unknown][] {
  return (form as { parts: [string, unknown][] }).parts;
}

describe('multipart file parts', () => {
  it('wraps a local file as an expo-file-system File that Expo fetch can encode', () => {
    const part = localFilePart('file:///cache/garment.jpg');
    expect(part).toBeInstanceOf(File);
    expect('bytes' in part).toBe(true);
  });

  it('never produces the { uri, name, type } shape Expo SDK 57 fetch rejects', () => {
    const part = localFilePart(
      'file:///cache/garment.jpg',
    ) as unknown as Record<string, unknown>;
    expect(part.type).toBeUndefined(); // the legacy shape carried name/type next to uri
    expect(Object.getPrototypeOf(part)).not.toBe(Object.prototype);
  });

  it('uploads a garment photo as a File part', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockResolvedValueOnce(ok({ id: 'g1', status: 'PROCESSING' }));

    await wardrobeApi.create({
      photo: {
        uri: 'file:///cache/garment.jpg',
        mimeType: 'image/jpeg',
        fileName: 'garment.jpg',
      },
    });

    const body = call(fetchMock).init.body;
    const image = partsOf(body).find(([field]) => field === 'image');
    expect(image?.[1]).toBeInstanceOf(File);
  });

  it('uploads body photos as File parts', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockResolvedValueOnce(ok({ id: 'a1' }));

    await new AvatarRemoteDataSource().create({
      front: {
        uri: 'file:///cache/front.jpg',
        mimeType: 'image/jpeg',
        fileName: 'front.jpg',
      },
      side: {
        uri: 'file:///cache/side.jpg',
        mimeType: 'image/jpeg',
        fileName: 'side.jpg',
      },
      heightCm: 172,
    });

    const parts = partsOf(call(fetchMock).init.body);
    expect(parts.map(([field]) => field)).toEqual([
      'heightCm',
      'frontPhoto',
      'sidePhoto',
    ]);
    // The photos are File parts; the height is a plain text field.
    for (const [field, value] of parts)
      if (field !== 'heightCm') expect(value).toBeInstanceOf(File);
  });
});
