import { File } from 'expo-file-system';
import { setApiAuthHandlers } from '../../../../src/core/api/client';
import { AvatarModelCache } from '../../../../src/core/capabilities/models/avatarModelCache';
import { AvatarRemoteDataSource } from '../../../../src/features/body-scan/data/datasources/AvatarRemoteDataSource';
import type { Avatar } from '../../../../src/features/body-scan/domain/entities/Avatar';
import type { AvatarRepository } from '../../../../src/features/body-scan/domain/repositories/AvatarRepository';
import { CreateAvatarUseCase } from '../../../../src/features/body-scan/domain/usecases/CreateAvatarUseCase';
import { READY_AVATAR } from '../../../helpers/backend';
import { localFiles } from '../../../helpers/files';
import {
  call,
  fail,
  headersOf,
  mockFetch,
  ok,
  respond,
  type FetchMock,
} from '../../../helpers/http';

const FRONT = {
  uri: 'file:///cache/front.jpg',
  mimeType: 'image/jpeg',
  fileName: 'garment.jpg',
};
const SIDE = {
  uri: 'file:///cache/side.jpg',
  mimeType: 'image/jpeg',
  fileName: 'garment.jpg',
};

describe('AvatarRemoteDataSource', () => {
  let fetchMock: FetchMock;
  const remote = new AvatarRemoteDataSource();

  beforeEach(() => {
    fetchMock = mockFetch();
    setApiAuthHandlers({
      getAccessToken: () => 'access-1',
      refreshAccessToken: async () => null,
    });
  });

  it('asks for an avatar from the saved measurements with no body, and the key the caller gave', async () => {
    fetchMock.mockResolvedValue(
      respond(202, { success: true, data: { id: 'av_1' } }),
    );

    await remote.createFromMeasurements('key-1234-abcd');

    const { url, init } = call(fetchMock);
    expect(new URL(url).pathname).toBe('/api/v1/avatar');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    // No body means no content type either: the API reads it as "no photos".
    expect(headersOf(init)['Content-Type']).toBeUndefined();
    expect(headersOf(init)['Idempotency-Key']).toBe('key-1234-abcd');
    expect(headersOf(init).Authorization).toBe('Bearer access-1');
  });

  it('treats "no avatar yet" (404 AVATAR_NOT_FOUND) as null, not an error', async () => {
    fetchMock.mockResolvedValue(fail(404, 'AVATAR_NOT_FOUND'));
    await expect(remote.get()).resolves.toBeNull();
  });

  it('still fails on other errors', async () => {
    fetchMock.mockResolvedValue(fail(500, 'INTERNAL_ERROR'));
    await expect(remote.get()).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
    });
  });

  it('uploads the photos under the field names the API expects', async () => {
    fetchMock.mockResolvedValue(
      respond(202, { success: true, data: { id: 'av_1' } }),
    );

    await remote.create({ front: FRONT, side: SIDE, heightCm: 172 });

    const { url, init } = call(fetchMock);
    expect(new URL(url).pathname).toBe('/api/v1/avatar');
    expect((init.body as unknown as { parts: unknown[] }).parts).toEqual([
      ['heightCm', '172'],
      ['frontPhoto', expect.any(File)],
      ['sidePhoto', expect.any(File)],
    ]);
  });

  it('sends no side photo when there is none', async () => {
    fetchMock.mockResolvedValue(
      respond(202, { success: true, data: { id: 'av_1' } }),
    );
    await remote.create({ front: FRONT, heightCm: 172 });
    const parts = (
      call(fetchMock).init.body as unknown as { parts: [string, unknown][] }
    ).parts;
    expect(parts.map(([name]) => name)).toEqual(['heightCm', 'frontPhoto']);
  });

  it('deletes with the 204 the API answers', async () => {
    fetchMock.mockResolvedValue(respond(204));
    await expect(remote.remove()).resolves.toBeUndefined();
    expect(call(fetchMock).init.method).toBe('DELETE');
  });

  it('reads the avatar', async () => {
    fetchMock.mockResolvedValue(ok(READY_AVATAR));
    await expect(remote.get()).resolves.toEqual(READY_AVATAR);
  });
});

describe('AvatarModelCache', () => {
  const download = jest.mocked(File.downloadFileAsync);

  it('redownloads a truncated legacy .glb rather than serving it forever', async () => {
    const cache = new AvatarModelCache();
    await cache.fileFor(READY_AVATAR);
    const size = jest
      .spyOn(File.prototype, 'size', 'get')
      .mockReturnValueOnce(8);
    try {
      await cache.fileFor(READY_AVATAR);
      expect(download).toHaveBeenCalledTimes(2);
    } finally {
      size.mockRestore();
    }
  });

  it('shares a concurrent download of the same revision', async () => {
    const cache = new AvatarModelCache();
    let finish: (() => void) | undefined;
    download.mockImplementationOnce(async (_url, target) => {
      await new Promise<void>(resolve => {
        finish = resolve;
      });
      const file = new File(target.uri);
      localFiles().add(file.uri);
      return file;
    });
    const firstRequest = cache.fileFor(READY_AVATAR);
    const secondRequest = cache.fileFor(READY_AVATAR);
    if (!finish) throw new Error('Download did not start');
    finish();
    const [first, second] = await Promise.all([firstRequest, secondRequest]);
    expect(first).toBe(second);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('removes orphaned temporary files from an interrupted process', async () => {
    const cache = new AvatarModelCache();
    await cache.fileFor(READY_AVATAR);
    localFiles().add('file:///cache/avatar-models/abandoned.part');
    await cache.fileFor(READY_AVATAR);
    expect(localFiles().has('file:///cache/avatar-models/abandoned.part')).toBe(
      false,
    );
  });

  it('rejects a download whose GLB header length disagrees with its size', async () => {
    const size = jest.spyOn(File.prototype, 'size', 'get').mockReturnValue(100);
    try {
      await expect(
        new AvatarModelCache().fileFor(READY_AVATAR),
      ).rejects.toThrow('Incomplete');
      expect(
        [...localFiles()].filter(uri => uri.includes('avatar-models')),
      ).toEqual([]);
    } finally {
      size.mockRestore();
    }
  });

  it('discards a partial failed download and downloads again', async () => {
    const cache = new AvatarModelCache();
    download.mockImplementationOnce(async (_url, target) => {
      const uri = typeof target === 'string' ? target : target.uri;
      localFiles().add(uri);
      throw new Error('Interrupted');
    });
    await expect(cache.fileFor(READY_AVATAR)).rejects.toThrow('Interrupted');
    expect(
      [...localFiles()].filter(uri => uri.includes('avatar-models')),
    ).toEqual([]);
    await cache.fileFor(READY_AVATAR);
    expect(download).toHaveBeenCalledTimes(2);
  });

  it('does not restore a model when a download finishes after clearing the cache', async () => {
    const cache = new AvatarModelCache();
    let finish: (() => void) | undefined;
    download.mockImplementationOnce(async (_url, target) => {
      await new Promise<void>(resolve => {
        finish = resolve;
      });
      const file =
        typeof target === 'string' ? new File(target) : new File(target.uri);
      localFiles().add(file.uri);
      return file;
    });
    const request = cache.fileFor(READY_AVATAR);
    const rejected = expect(request).rejects.toThrow();
    if (!finish) throw new Error('Download did not start');
    cache.clear();
    finish();
    await rejected;
    expect(
      [...localFiles()].filter(uri => uri.includes('avatar-models')),
    ).toEqual([]);
  });

  it('downloads the model once, then serves the local file', async () => {
    const cache = new AvatarModelCache();

    const first = await cache.fileFor(READY_AVATAR);
    const second = await cache.fileFor(READY_AVATAR);

    expect(first).toBe(second);
    expect(first).toMatch(/^file:\/\/\/cache\/avatar-models\/av_1-\d+\.glb$/);
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0]?.[0]).toBe(READY_AVATAR.meshUrl);
  });

  it('does not download again when only the signed URL changed', async () => {
    const cache = new AvatarModelCache();
    await cache.fileFor(READY_AVATAR);

    await cache.fileFor({
      ...READY_AVATAR,
      meshUrl: `${READY_AVATAR.meshUrl}-resigned`,
    });

    expect(download).toHaveBeenCalledTimes(1);
  });

  it('downloads a regenerated model and deletes the old one', async () => {
    const cache = new AvatarModelCache();
    const old = await cache.fileFor(READY_AVATAR);

    const regenerated = await cache.fileFor({
      ...READY_AVATAR,
      processedAt: '2026-10-17T09:00:00.000Z',
    });

    expect(regenerated).not.toBe(old);
    expect(localFiles().has(regenerated)).toBe(true);
    expect(localFiles().has(old)).toBe(false);
  });

  it('clears every stored model', async () => {
    const cache = new AvatarModelCache();
    const file = await cache.fileFor(READY_AVATAR);

    cache.clear();

    expect(localFiles().has(file)).toBe(false);
  });

  it('refuses an avatar without a model', async () => {
    await expect(
      new AvatarModelCache().fileFor({ ...READY_AVATAR, meshUrl: null }),
    ).rejects.toThrow();
    expect(download).not.toHaveBeenCalled();
  });
});

describe('CreateAvatarUseCase', () => {
  function repositoryThat(
    create: AvatarRepository['create'],
  ): AvatarRepository {
    return {
      get: jest.fn(),
      create: jest.fn(create),
      createFromMeasurements: jest.fn(),
      remove: jest.fn(),
      modelFile: jest.fn(),
    };
  }

  it('deletes the body photos from the device after a successful upload', async () => {
    const discard = jest.fn();
    const generating: Avatar = {
      ...READY_AVATAR,
      status: 'GENERATING',
      meshUrl: null,
    };
    const useCase = new CreateAvatarUseCase(
      repositoryThat(async () => generating),
      discard,
    );

    await expect(
      useCase.execute({ front: FRONT, side: SIDE, heightCm: 172 }),
    ).resolves.toBe(generating);

    expect(discard).toHaveBeenCalledWith(FRONT.uri);
    expect(discard).toHaveBeenCalledWith(SIDE.uri);
  });

  it('deletes them after a failed upload too', async () => {
    const discard = jest.fn();
    const useCase = new CreateAvatarUseCase(
      repositoryThat(async () => {
        throw new Error('offline');
      }),
      discard,
    );

    await expect(
      useCase.execute({ front: FRONT, heightCm: 172 }),
    ).rejects.toThrow('offline');

    expect(discard).toHaveBeenCalledWith(FRONT.uri);
  });
});
