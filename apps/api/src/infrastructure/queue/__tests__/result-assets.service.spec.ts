import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorageService } from '../../storage/storage.service';
import type { WorkerStorageService } from '../../storage/worker-storage.service';
import { ResultAssetsService } from '../result-assets.service';

const FOLDER = 'users/usr_1/garments/gar_1/';
const PROCESSED = `${FOLDER}processed.png`;
const THUMB = `${FOLDER}thumb.webp`;

interface FakeBucket {
  bucketName: string;
  copyFrom: ReturnType<typeof vi.fn>;
  deleteObjects: ReturnType<typeof vi.fn>;
}

function makeBucket(bucketName: string): FakeBucket {
  return {
    bucketName,
    copyFrom: vi.fn(async (_source: string, _key: string) => true),
    deleteObjects: vi.fn(async (keys: readonly string[]) => keys.length),
  };
}

function makeService(assets: FakeBucket, worker: FakeBucket): ResultAssetsService {
  return new ResultAssetsService(
    assets as unknown as StorageService,
    worker as unknown as WorkerStorageService,
  );
}

describe('ResultAssetsService (two buckets)', () => {
  let assets: FakeBucket;
  let worker: FakeBucket;
  let service: ResultAssetsService;

  beforeEach(() => {
    assets = makeBucket('assets');
    worker = makeBucket('worker');
    service = makeService(assets, worker);
  });

  describe('promote', () => {
    it('copies each result key from the worker bucket into the assets bucket, once', async () => {
      const result = await service.promote({
        folder: FOLDER,
        keys: [PROCESSED, THUMB, PROCESSED, null],
      });

      expect(result).toEqual({ status: 'promoted', keys: [PROCESSED, THUMB] });
      expect(assets.copyFrom).toHaveBeenCalledTimes(2);
      expect(assets.copyFrom).toHaveBeenCalledWith('worker', PROCESSED);
      expect(assets.copyFrom).toHaveBeenCalledWith('worker', THUMB);
      expect(worker.copyFrom).not.toHaveBeenCalled();
    });

    it("refuses a key that sits in another user's folder and copies nothing", async () => {
      const foreign = 'users/usr_2/garments/gar_9/processed.png';

      const result = await service.promote({ folder: FOLDER, keys: [PROCESSED, foreign] });

      expect(result).toEqual({ status: 'refused', code: 'RESULT_KEYS_INVALID' });
      expect(assets.copyFrom).not.toHaveBeenCalled();
    });

    it.each([
      [
        'a sibling folder that starts with the same characters',
        'users/usr_1/garments/gar_10/processed.png',
      ],
      ['a parent-directory segment', `${FOLDER}../gar_2/processed.png`],
      ['an empty segment', `${FOLDER}/processed.png`],
      ['a backslash', `${FOLDER}a\\b.png`],
      ['no file name', FOLDER],
      ['a leading slash', `/${PROCESSED}`],
      ['a dot segment', `${FOLDER}./processed.png`],
      ['a character outside the key alphabet', `${FOLDER}processed.png?x=1`],
    ])('refuses %s', async (_label, key) => {
      const result = await service.promote({ folder: FOLDER, keys: [key] });

      expect(result).toEqual({ status: 'refused', code: 'RESULT_KEYS_INVALID' });
      expect(assets.copyFrom).not.toHaveBeenCalled();
    });

    it('refuses every key when the job has no folder to check them against', async () => {
      const result = await service.promote({ folder: null, keys: [PROCESSED] });

      expect(result).toEqual({ status: 'refused', code: 'RESULT_KEYS_INVALID' });
      expect(assets.copyFrom).not.toHaveBeenCalled();
    });

    it('fails the result when a staged object is not in the worker bucket', async () => {
      assets.copyFrom.mockImplementation(async (_source: string, key: string) => key !== THUMB);

      const result = await service.promote({ folder: FOLDER, keys: [PROCESSED, THUMB] });

      expect(result).toEqual({ status: 'refused', code: 'RESULT_ASSET_MISSING' });
    });

    it('lets a storage outage propagate, so the delivery is retried rather than the job failed', async () => {
      assets.copyFrom.mockRejectedValue(new Error('connect ECONNREFUSED'));

      await expect(service.promote({ folder: FOLDER, keys: [PROCESSED] })).rejects.toThrow(
        'ECONNREFUSED',
      );
    });
  });

  describe('release', () => {
    it('deletes the staged objects from the worker bucket only', async () => {
      await service.release([PROCESSED, THUMB]);

      expect(worker.deleteObjects).toHaveBeenCalledWith([PROCESSED, THUMB]);
      expect(assets.deleteObjects).not.toHaveBeenCalled();
    });

    it('never throws: a failed cleanup is left to the nightly sweep', async () => {
      worker.deleteObjects.mockRejectedValue(new Error('boom'));

      await expect(service.release([PROCESSED])).resolves.toBeUndefined();
    });

    it('does nothing for an empty list', async () => {
      await service.release([]);

      expect(worker.deleteObjects).not.toHaveBeenCalled();
    });
  });
});

describe('ResultAssetsService (one bucket)', () => {
  let shared: FakeBucket;
  let service: ResultAssetsService;

  beforeEach(() => {
    shared = makeBucket('assets');
    service = makeService(shared, shared);
  });

  it('copies nothing, because the result is already in the assets bucket', async () => {
    const result = await service.promote({ folder: FOLDER, keys: [PROCESSED, THUMB] });

    expect(result).toEqual({ status: 'promoted', keys: [PROCESSED, THUMB] });
    expect(shared.copyFrom).not.toHaveBeenCalled();
  });

  it("still refuses another user's key: the ownership check does not depend on the split", async () => {
    const result = await service.promote({
      folder: FOLDER,
      keys: ['users/usr_2/garments/gar_9/processed.png'],
    });

    expect(result).toEqual({ status: 'refused', code: 'RESULT_KEYS_INVALID' });
  });

  it('never deletes on release: the staged object is the real one', async () => {
    await service.release([PROCESSED, THUMB]);

    expect(shared.deleteObjects).not.toHaveBeenCalled();
  });
});
