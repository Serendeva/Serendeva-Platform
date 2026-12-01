import { Injectable, Logger } from '@nestjs/common';
import { StorageService } from '../storage/storage.service';
import { WorkerStorageService } from '../storage/worker-storage.service';

/**
 * The files a worker result names, and the one folder the job may write to. The handler knows both:
 * the folder comes from the job's owner and entity (CONTRACTS_AND_EVENTS.md §6), the keys from its
 * parsed result. `folder: null` means the job has no owner or entity to check against.
 */
export interface ResultAssets {
  readonly folder: string | null;
  readonly keys: readonly (string | null)[];
}

export type PromoteResult =
  | { readonly status: 'promoted'; readonly keys: readonly string[] }
  | { readonly status: 'refused'; readonly code: 'RESULT_KEYS_INVALID' | 'RESULT_ASSET_MISSING' };

/** Ids and file names only: no `?`, `#`, `%`, spaces or backslashes that a URL or path parser reads differently. */
const KEY_PATTERN = /^[A-Za-z0-9/_.-]+$/;

/** True when `key` is a file strictly inside `folder`, with no empty or dot segments to climb out. */
function isInsideFolder(folder: string, key: string): boolean {
  if (!folder.endsWith('/') || !key.startsWith(folder) || key.length === folder.length)
    return false;
  if (!KEY_PATTERN.test(key)) return false;
  return key.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/**
 * Moves what a worker produced from the worker's bucket into the assets bucket, after proving the
 * worker only named files the job owns (docs/decisions/worker-bucket.md).
 *
 * The check matters more than the copy. The API copies with its own credential, which can overwrite any
 * object in the assets bucket: without it, a worker could name another user's file as its output.
 * It also runs in one-bucket mode, where nothing is copied, because the API stores and later signs
 * whatever key the worker returned.
 */
@Injectable()
export class ResultAssetsService {
  private readonly logger = new Logger(ResultAssetsService.name);

  constructor(
    private readonly assets: StorageService,
    private readonly worker: WorkerStorageService,
  ) {}

  /**
   * `refused` means the worker's result cannot be trusted (`RESULT_KEYS_INVALID`) or is incomplete
   * (`RESULT_ASSET_MISSING`): the caller fails the job. A storage outage is not a verdict on the job, so
   * it is thrown and the delivery is retried. Copying an object again overwrites it with the same bytes.
   */
  async promote(result: ResultAssets): Promise<PromoteResult> {
    const keys = [...new Set(result.keys.filter((key): key is string => key !== null))];
    const { folder } = result;
    if (folder === null || !keys.every((key) => isInsideFolder(folder, key))) {
      // Neither the folder nor the keys are logged: they carry user ids.
      this.logger.warn('A worker result named files outside its job folder; refusing it');
      return { status: 'refused', code: 'RESULT_KEYS_INVALID' };
    }
    if (this.isOneBucket()) return { status: 'promoted', keys };

    for (const key of keys) {
      const copied = await this.assets.copyFrom(this.worker.bucketName, key);
      if (!copied) {
        this.logger.warn('A worker result named a file that is not in the worker bucket');
        return { status: 'refused', code: 'RESULT_ASSET_MISSING' };
      }
    }
    return { status: 'promoted', keys };
  }

  /**
   * Deletes the staged copies once the result is committed. Best effort: what is left behind is deleted
   * by the nightly sweep of the worker bucket. In one-bucket mode the staged object is the real one,
   * so nothing is deleted.
   */
  async release(keys: readonly string[]): Promise<void> {
    if (keys.length === 0 || this.isOneBucket()) return;
    try {
      await this.worker.deleteObjects(keys);
    } catch (err) {
      this.logger.warn(`Could not delete ${keys.length} staged result file(s): ${String(err)}`);
    }
  }

  private isOneBucket(): boolean {
    return this.assets.bucketName === this.worker.bucketName;
  }
}
