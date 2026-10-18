import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FileTooLargeException,
  InvalidFileTypeException,
} from '../../../infrastructure/storage/storage.exceptions';
import { WardrobeService } from '../wardrobe.service';
import {
  GarmentLimitExceededException,
  GarmentNotFoundException,
} from '../exceptions/wardrobe.exceptions';

function makeFile(): Express.Multer.File {
  return { buffer: Buffer.from('fake'), originalname: 'shirt.jpg' } as Express.Multer.File;
}

function makeDeps() {
  const garments = new Map<string, Record<string, unknown>>();
  let garmentSeq = 0;
  const prisma = {
    garment: {
      count: vi.fn(async () => garments.size),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `gar_${++garmentSeq}`;
        const row = { id, status: 'UPLOADING', ...data };
        garments.set(id, row);
        return row;
      }),
      update: vi.fn(
        async ({
          where: { id },
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = garments.get(id);
          if (!row) throw new Error(`test setup failed: unknown garment ${id}`);
          Object.assign(row, data);
          return row;
        },
      ),
      findFirst: vi.fn(
        async ({ where: { id, userId } }: { where: { id: string; userId: string } }) => {
          const row = garments.get(id);
          return row && row.userId === userId ? row : null;
        },
      ),
      findMany: vi.fn(async () => [...garments.values()]),
      deleteMany: vi.fn(async ({ where: { id } }: { where: { id: string } }) => {
        const existed = garments.delete(id);
        return { count: existed ? 1 : 0 };
      }),
      delete: vi.fn(async ({ where: { id } }: { where: { id: string } }) => {
        garments.delete(id);
      }),
      groupBy: vi.fn(async () => []),
    },
    processingJob: {
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'job_1',
        ...data,
      })),
    },
  };
  const storage = {
    uploadSanitized: vi.fn(async () => 'users/usr_1/garments/gar_1/original.jpg'),
    deletePrefix: vi.fn(async () => undefined),
    getSignedUrl: vi.fn(async (key: string) => `https://signed.example.test/${key}`),
  };
  const queue = { enqueue: vi.fn(async () => undefined) };
  return { prisma, storage, queue, garments };
}

describe('WardrobeService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: WardrobeService;

  beforeEach(() => {
    deps = makeDeps();
    service = new WardrobeService(deps.prisma as never, deps.storage as never, deps.queue as never);
  });

  describe('createGarment', () => {
    it('should create the garment row before uploading, then enqueue processing', async () => {
      const garment = await service.createGarment('usr_1', {}, makeFile(), 'trace_1');

      expect(deps.prisma.garment.create).toHaveBeenCalled();
      expect(deps.storage.uploadSanitized).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('usr_1'),
      );
      const uploadCallOrder = deps.storage.uploadSanitized.mock.invocationCallOrder[0];
      const createCallOrder = deps.prisma.garment.create.mock.invocationCallOrder[0];
      expect(createCallOrder).toBeLessThan(uploadCallOrder);

      expect(deps.queue.enqueue).toHaveBeenCalledWith(
        'garment',
        'garment:process',
        expect.any(String),
        'trace_1',
        'usr_1',
        expect.objectContaining({ garmentId: garment.id, options: { generate3d: false } }),
      );
      expect(garment.status).toBe('PROCESSING');
    });

    it('should throw GarmentLimitExceededException at 500 garments', async () => {
      deps.prisma.garment.count.mockResolvedValue(500);
      await expect(service.createGarment('usr_1', {}, makeFile(), 'trace_1')).rejects.toThrow(
        GarmentLimitExceededException,
      );
      expect(deps.storage.uploadSanitized).not.toHaveBeenCalled();
    });

    it('should throw when 5 garment:process jobs are already active for the user', async () => {
      deps.prisma.processingJob.count.mockResolvedValue(5);
      await expect(service.createGarment('usr_1', {}, makeFile(), 'trace_1')).rejects.toThrow();
      expect(deps.storage.uploadSanitized).not.toHaveBeenCalled();
    });

    it.each([
      ['an unsupported/invalid image', () => new InvalidFileTypeException('unrecognized format')],
      ['an oversize image', () => new FileTooLargeException()],
    ])(
      'should remove the garment row (not leave a FAILED ghost counting toward the limit) when the client sent %s',
      async (_label, makeError) => {
        const error = makeError();
        deps.storage.uploadSanitized.mockRejectedValueOnce(error);

        await expect(service.createGarment('usr_1', {}, makeFile(), 'trace_1')).rejects.toBe(error);

        expect(deps.garments.size).toBe(0);
        expect(deps.prisma.processingJob.create).not.toHaveBeenCalled();
      },
    );

    it('should mark the garment FAILED (not left at UPLOADING) if the upload step throws', async () => {
      const uploadError = new Error('R2 bucket unreachable');
      deps.storage.uploadSanitized.mockRejectedValueOnce(uploadError);

      await expect(service.createGarment('usr_1', {}, makeFile(), 'trace_1')).rejects.toThrow(
        uploadError,
      );

      const [garment] = [...deps.garments.values()];
      expect(garment.status).toBe('FAILED');
      expect(garment.errorMessage).toEqual(expect.any(String));
      expect(garment.errorMessage).not.toHaveLength(0);
    });
  });

  describe('getGarment', () => {
    it('should throw GarmentNotFoundException when the garment does not belong to the caller', async () => {
      const garment = await service.createGarment('usr_1', {}, makeFile(), 'trace_1');
      await expect(service.getGarment('usr_2', garment.id)).rejects.toThrow(
        GarmentNotFoundException,
      );
    });
  });

  describe('listGarments', () => {
    // Regression test for the isFavorite boolean-coercion bug: garmentFilterSchema used to
    // use z.coerce.boolean(), under which `Boolean("false") === true` in JS -- so a filter of
    // isFavorite=false was silently passed through as `true`, returning favorites-ONLY (the
    // opposite of what was asked). This asserts the service passes `false` straight through
    // to Prisma's `where` clause, not coerced to `true`.
    it('should filter to isFavorite: false in the Prisma where clause when the query says isFavorite=false', async () => {
      await service.listGarments('usr_1', {
        isFavorite: false,
        page: 1,
        pageSize: 20,
        sort: 'createdAt',
        order: 'desc',
      });

      expect(deps.prisma.garment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ isFavorite: false }) }),
      );
    });

    it('should filter to isFavorite: true in the Prisma where clause when the query says isFavorite=true', async () => {
      await service.listGarments('usr_1', {
        isFavorite: true,
        page: 1,
        pageSize: 20,
        sort: 'createdAt',
        order: 'desc',
      });

      expect(deps.prisma.garment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ isFavorite: true }) }),
      );
    });

    it('should omit isFavorite from the where clause entirely when not provided', async () => {
      await service.listGarments('usr_1', {
        page: 1,
        pageSize: 20,
        sort: 'createdAt',
        order: 'desc',
      });

      const calls = deps.prisma.garment.findMany.mock.calls as unknown as [
        { where: Record<string, unknown> },
      ][];
      const [[call]] = calls;
      expect(call.where).not.toHaveProperty('isFavorite');
    });
  });

  describe('deleteGarment', () => {
    it('should delete the R2 prefix before deleting the row', async () => {
      const garment = await service.createGarment('usr_1', {}, makeFile(), 'trace_1');

      await service.deleteGarment('usr_1', garment.id);

      expect(deps.storage.deletePrefix).toHaveBeenCalledWith(`users/usr_1/garments/${garment.id}/`);
      const deleteCallOrder = deps.prisma.garment.delete.mock.invocationCallOrder[0];
      const prefixCallOrder = deps.storage.deletePrefix.mock.invocationCallOrder[0];
      expect(prefixCallOrder).toBeLessThan(deleteCallOrder);
    });
  });
});
