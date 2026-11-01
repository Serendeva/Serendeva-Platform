import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { StorageService } from '../storage.service';

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn(async () => 'https://signed.example.test/object-key'),
}));
import { getSignedUrl as mockedPresign } from '@aws-sdk/s3-request-presigner';

function makeMulterFile(buffer: Buffer): Express.Multer.File {
  return {
    fieldname: 'image',
    originalname: 'upload.jpg',
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: buffer.length,
    buffer,
    stream: undefined as never,
    destination: '',
    filename: '',
    path: '',
  } as Express.Multer.File;
}

async function makeValidJpegFile(): Promise<Express.Multer.File> {
  const buffer = await sharp({
    create: { width: 400, height: 400, channels: 3, background: { r: 100, g: 100, b: 100 } },
  })
    .jpeg()
    .toBuffer();
  return makeMulterFile(buffer);
}

function makeConfig(bucket = 'test-bucket'): ConfigService {
  return { get: () => bucket } as unknown as ConfigService;
}

describe('StorageService', () => {
  let s3: { send: ReturnType<typeof vi.fn> };
  let service: StorageService;

  beforeEach(() => {
    vi.clearAllMocks();
    s3 = { send: vi.fn(async () => ({})) };
    service = new StorageService(s3 as never, makeConfig());
  });

  describe('putJson', () => {
    it('writes the text as one private application/json object', async () => {
      await service.putJson('tmp/exports/usr_1/exp_1.json', '{"a":1}');

      expect(s3.send).toHaveBeenCalledTimes(1);
      const command = s3.send.mock.calls[0][0] as PutObjectCommand;
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input).toMatchObject({
        Bucket: 'test-bucket',
        Key: 'tmp/exports/usr_1/exp_1.json',
        ContentType: 'application/json',
        CacheControl: 'private, max-age=0',
      });
      expect(Buffer.from(command.input.Body as Uint8Array).toString('utf8')).toBe('{"a":1}');
    });

    it('rejects a key with path tricks or without a .json name, writing nothing', async () => {
      for (const key of [
        '../x.json',
        'tmp/exports/a b.json',
        'tmp/exports/usr_1/',
        'tmp/x.png',
        '',
      ]) {
        await expect(service.putJson(key, '{}')).rejects.toThrow('Invalid key');
      }
      expect(s3.send).not.toHaveBeenCalled();
    });

    it('lets a storage failure through, so the caller can fail the export', async () => {
      s3.send.mockRejectedValueOnce(new Error('R2 unreachable'));
      await expect(service.putJson('tmp/exports/usr_1/exp_1.json', '{}')).rejects.toThrow(
        'R2 unreachable',
      );
    });
  });

  describe('uploadSanitized', () => {
    it('should sanitize the image, upload it, and return the object key', async () => {
      const file = await makeValidJpegFile();

      const originalBuffer = file.buffer;

      const key = await service.uploadSanitized(file, 'users/usr_1/garments/gar_1/original');

      expect(key).toBe('users/usr_1/garments/gar_1/original.jpg');
      expect(s3.send).toHaveBeenCalledTimes(1);
      const command = s3.send.mock.calls[0][0] as PutObjectCommand;
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input.Bucket).toBe('test-bucket');
      expect(command.input.Key).toBe('users/usr_1/garments/gar_1/original.jpg');
      expect(command.input.CacheControl).toBe('private, max-age=0');

      // The uploaded Body must be the sanitized/re-encoded buffer, never the raw
      // upload -- otherwise sharp's EXIF/GPS strip is silently bypassed.
      expect(command.input.Body).not.toBe(originalBuffer);
      const uploadedMeta = await sharp(command.input.Body as Buffer).metadata();
      expect(uploadedMeta.format).toBe('jpeg');
      expect(uploadedMeta.exif).toBeUndefined();
    });

    it('should reject a keyPrefix with disallowed characters before touching S3', async () => {
      const file = await makeValidJpegFile();

      await expect(service.uploadSanitized(file, '../escape')).rejects.toThrow();
      expect(s3.send).not.toHaveBeenCalled();
    });
  });

  describe('getSignedUrl', () => {
    it('should mint a signed GET URL for the given key', async () => {
      const url = await service.getSignedUrl('users/usr_1/garments/gar_1/original.jpg');

      expect(url).toBe('https://signed.example.test/object-key');
      const [, command, options] = (mockedPresign as ReturnType<typeof vi.fn>).mock.calls[0] as [
        unknown,
        GetObjectCommand,
        { expiresIn: number },
      ];
      expect(command).toBeInstanceOf(GetObjectCommand);
      expect(command.input.Key).toBe('users/usr_1/garments/gar_1/original.jpg');
      expect(options.expiresIn).toBe(3600);
    });
  });

  describe('deleteObject', () => {
    it('should send a DeleteObjectCommand for the given key', async () => {
      await service.deleteObject('users/usr_1/garments/gar_1/original.jpg');

      expect(s3.send).toHaveBeenCalledTimes(1);
      const command = s3.send.mock.calls[0][0] as DeleteObjectCommand;
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input.Key).toBe('users/usr_1/garments/gar_1/original.jpg');
    });
  });

  describe('deletePrefix', () => {
    it('should reject an empty prefix before touching S3', async () => {
      await expect(service.deletePrefix('')).rejects.toThrow();
      expect(s3.send).not.toHaveBeenCalled();
    });

    it('should reject a whitespace-only prefix before touching S3', async () => {
      await expect(service.deletePrefix('   ')).rejects.toThrow();
      expect(s3.send).not.toHaveBeenCalled();
    });

    it('should no-op on a prefix matching zero objects', async () => {
      s3.send.mockResolvedValueOnce({ Contents: [], IsTruncated: false });

      await service.deletePrefix('users/usr_nobody/');

      expect(s3.send).toHaveBeenCalledTimes(1);
      expect(s3.send.mock.calls[0][0]).toBeInstanceOf(ListObjectsV2Command);
    });

    it('should paginate the listing and batch-delete in chunks of <=1000', async () => {
      const page1Keys = Array.from(
        { length: 1500 },
        (_, i) => `users/usr_1/garments/gar_${i}/original.jpg`,
      );

      s3.send.mockImplementation(async (command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          if (!command.input.ContinuationToken) {
            return {
              Contents: page1Keys.map((Key) => ({ Key })),
              IsTruncated: true,
              NextContinuationToken: 'tok1',
            };
          }
          return { Contents: [], IsTruncated: false };
        }
        if (command instanceof DeleteObjectsCommand) {
          return { Deleted: command.input.Delete?.Objects };
        }
        throw new Error(`unexpected command: ${command?.constructor?.name}`);
      });

      await service.deletePrefix('users/usr_1/');

      const listCalls = s3.send.mock.calls.filter(([c]) => c instanceof ListObjectsV2Command);
      const deleteCalls = s3.send.mock.calls.filter(([c]) => c instanceof DeleteObjectsCommand);
      expect(listCalls).toHaveLength(2); // one page with results, one empty page ending pagination
      expect(deleteCalls).toHaveLength(2); // 1500 keys -> batches of 1000 + 500
      expect((deleteCalls[0][0] as DeleteObjectsCommand).input.Delete?.Objects).toHaveLength(1000);
      expect((deleteCalls[1][0] as DeleteObjectsCommand).input.Delete?.Objects).toHaveLength(500);
    });

    it('should throw when DeleteObjectsCommand reports per-key failures in its Errors array', async () => {
      s3.send.mockImplementation(async (command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          return {
            Contents: [
              { Key: 'users/usr_1/garments/gar_1/original.jpg' },
              { Key: 'users/usr_1/garments/gar_2/original.jpg' },
            ],
            IsTruncated: false,
          };
        }
        if (command instanceof DeleteObjectsCommand) {
          // S3/R2 returns HTTP 200 even when individual keys fail; failures land
          // in the response's Errors array rather than a thrown exception.
          return {
            Deleted: [{ Key: 'users/usr_1/garments/gar_1/original.jpg' }],
            Errors: [
              {
                Key: 'users/usr_1/garments/gar_2/original.jpg',
                Code: 'AccessDenied',
                Message: 'Access Denied',
              },
            ],
          };
        }
        throw new Error(`unexpected command: ${command?.constructor?.name}`);
      });

      const err = await service.deletePrefix('users/usr_1/').catch((e: unknown) => e);
      expect((err as Error).message).toMatch(/1 object\(s\).*AccessDenied/);
      // Object keys are not repeated into the error (and from there into logs): under tmp/body-photos/
      // they are a record of who took a body photo and when.
      expect((err as Error).message).not.toContain('gar_2');
      // Nor the prefix: under tmp/body-photos/{userId}/ it names who took a body photo.
      expect((err as Error).message).not.toContain('users/usr_1');
    });
  });

  describe('listObjects', () => {
    it('rejects a blank prefix before touching S3', async () => {
      const walk = async (): Promise<void> => {
        for await (const _page of service.listObjects('  ')) void _page;
      };
      await expect(walk()).rejects.toThrow();
      expect(s3.send).not.toHaveBeenCalled();
    });

    it('yields one page per listing call with key and last-modified time, following the continuation token', async () => {
      const when = new Date('2026-10-19T00:00:00.000Z');
      s3.send.mockImplementation(async (command: unknown) => {
        if (!(command instanceof ListObjectsV2Command)) return {};
        return command.input.ContinuationToken
          ? { Contents: [{ Key: 'users/u/b', LastModified: when }], IsTruncated: false }
          : {
              Contents: [{ Key: 'users/u/a', LastModified: when }, { Key: 'users/u/nodate' }],
              IsTruncated: true,
              NextContinuationToken: 'next',
            };
      });

      const pages: unknown[] = [];
      for await (const page of service.listObjects('users/')) pages.push(page);

      expect(pages).toEqual([
        [
          { key: 'users/u/a', lastModified: when },
          { key: 'users/u/nodate', lastModified: undefined },
        ],
        [{ key: 'users/u/b', lastModified: when }],
      ]);
    });
  });

  describe('deleteObjects', () => {
    it('deletes the given keys in batches of at most 1000 and returns how many', async () => {
      const keys = Array.from({ length: 1200 }, (_, i) => `users/u/k${i}`);
      await expect(service.deleteObjects(keys)).resolves.toBe(1200);
      const deletes = s3.send.mock.calls
        .map((c) => c[0])
        .filter((c): c is DeleteObjectsCommand => c instanceof DeleteObjectsCommand);
      expect(deletes.map((d) => d.input.Delete?.Objects?.length)).toEqual([1000, 200]);
    });

    it('does nothing for an empty list', async () => {
      await expect(service.deleteObjects([])).resolves.toBe(0);
      expect(s3.send).not.toHaveBeenCalled();
    });

    it('fails with error codes only, never the keys', async () => {
      s3.send.mockResolvedValue({ Errors: [{ Key: 'users/secret-user/x', Code: 'AccessDenied' }] });
      const err = await service.deleteObjects(['users/secret-user/x']).catch((e: unknown) => e);
      expect((err as Error).message).toMatch(/AccessDenied/);
      expect((err as Error).message).not.toContain('secret-user');
    });
  });

  describe('deleteOlderThan', () => {
    const CUTOFF = new Date('2026-10-20T00:00:00.000Z');
    const old = new Date('2026-10-19T00:00:00.000Z');
    const fresh = new Date('2026-10-20T12:00:00.000Z');

    it('rejects a blank prefix before touching S3', async () => {
      await expect(service.deleteOlderThan('  ', CUTOFF)).rejects.toThrow();
      expect(s3.send).not.toHaveBeenCalled();
    });

    it('deletes only objects last modified before the cutoff, and reports how many', async () => {
      s3.send.mockImplementation(async (command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          return {
            Contents: [
              { Key: 'tmp/body-photos/u1/j1/front.jpg', LastModified: old },
              { Key: 'tmp/body-photos/u1/j2/front.jpg', LastModified: fresh },
              { Key: 'tmp/body-photos/u2/j3/side.jpg', LastModified: old },
            ],
            IsTruncated: false,
          };
        }
        return {};
      });

      await expect(service.deleteOlderThan('tmp/body-photos/', CUTOFF)).resolves.toBe(2);

      const deletes = s3.send.mock.calls
        .map((c) => c[0])
        .filter((c): c is DeleteObjectsCommand => c instanceof DeleteObjectsCommand);
      expect(deletes).toHaveLength(1);
      expect(deletes[0]?.input.Delete?.Objects?.map((o) => o.Key)).toEqual([
        'tmp/body-photos/u1/j1/front.jpg',
        'tmp/body-photos/u2/j3/side.jpg',
      ]);
    });

    it('keeps an object whose age is unknown rather than guessing', async () => {
      s3.send.mockImplementation(async (command: unknown) =>
        command instanceof ListObjectsV2Command
          ? { Contents: [{ Key: 'tmp/body-photos/u1/j1/front.jpg' }], IsTruncated: false }
          : {},
      );
      await expect(service.deleteOlderThan('tmp/body-photos/', CUTOFF)).resolves.toBe(0);
      expect(s3.send.mock.calls.some((c) => c[0] instanceof DeleteObjectsCommand)).toBe(false);
    });

    it('walks every page of the listing', async () => {
      s3.send.mockImplementation(async (command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          return command.input.ContinuationToken
            ? { Contents: [{ Key: 'tmp/b/2', LastModified: old }], IsTruncated: false }
            : {
                Contents: [{ Key: 'tmp/b/1', LastModified: old }],
                IsTruncated: true,
                NextContinuationToken: 'next',
              };
        }
        return {};
      });
      await expect(service.deleteOlderThan('tmp/b/', CUTOFF)).resolves.toBe(2);
    });

    it('fails loudly when S3 reports objects it could not delete', async () => {
      s3.send.mockImplementation(async (command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          return { Contents: [{ Key: 'tmp/b/1', LastModified: old }], IsTruncated: false };
        }
        return { Errors: [{ Key: 'tmp/b/1', Code: 'AccessDenied' }] };
      });
      await expect(service.deleteOlderThan('tmp/b/', CUTOFF)).rejects.toThrow(/AccessDenied/);
    });
  });
});
