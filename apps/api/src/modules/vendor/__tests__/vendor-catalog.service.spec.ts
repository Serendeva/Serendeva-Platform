import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import type { CreateCatalogItemInput } from '@serendeva/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidFileTypeException } from '../../../infrastructure/storage/storage.exceptions';
import { toCatalogItemResponse, type CatalogItemRow } from '../dto/catalog.dto';
import {
  CatalogItemChangedException,
  CatalogItemNotFoundException,
} from '../exceptions/catalog.exceptions';
import { VendorInactiveException, VendorNotFoundException } from '../exceptions/vendor.exceptions';
import { VendorCatalogService } from '../vendor-catalog.service';

type Row = Record<string, unknown> & { id: string; vendorId: string; imageKey: string };
type Where = Readonly<Record<string, unknown>>;

const INPUT: CreateCatalogItemInput = {
  name: 'Linen shirt',
  category: 'TOP',
  price: '49.90',
  currency: 'USD',
  productUrl: 'https://shop.example/linen',
  availableSizes: ['S', 'M'],
  inStock: true,
  generate3d: true,
};

const image = (): Express.Multer.File =>
  ({ buffer: Buffer.from('photo'), originalname: 'shirt.jpg' }) as Express.Multer.File;

/**
 * An in-memory catalog whose queries match on EVERY key of `where`, like the database does, so a
 * query that loses its `vendorId` scope reaches other vendors' rows here too and the tests notice.
 */
function makeDeps(vendor = { vendorId: 'ven_1', isActive: true }) {
  const rows = new Map<string, Row>();
  const calls: string[] = [];
  let seq = 0;
  const matches = (row: Row, where: Where): boolean =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const find = (where: Where): Row | undefined =>
    [...rows.values()].find((row) => matches(row, where));
  const prisma = {
    vendorMember: {
      findUnique: vi.fn(async ({ where }: { where: { userId: string } }) =>
        where.userId === 'user_1'
          ? { vendorId: vendor.vendorId, vendor: { isActive: vendor.isActive } }
          : null,
      ),
    },
    catalogItem: {
      create: vi.fn(async ({ data }: { data: Omit<Row, 'id'> }) => {
        const row = { id: `cat_${++seq}`, ...data } as Row;
        rows.set(row.id, row);
        calls.push(`row:create active=${String(row.isActive)}`);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        const row = find(where);
        if (!row) throw new Error('P2025: record to update not found');
        Object.assign(row, data);
        calls.push(`row:update active=${String(row.isActive)}`);
        return { ...row };
      }),
      findFirst: vi.fn(async ({ where }: { where: Where }) => {
        const row = find(where);
        return row ? { ...row } : null;
      }),
      findMany: vi.fn(async ({ where }: { where: Where }) =>
        [...rows.values()].filter((row) => matches(row, where)),
      ),
      count: vi.fn(
        async ({ where }: { where: Where }) =>
          [...rows.values()].filter((row) => matches(row, where)).length,
      ),
      delete: vi.fn(async ({ where }: { where: Where }) => {
        const row = find(where);
        if (!row) throw new Error('P2025: record to delete not found');
        rows.delete(row.id);
        calls.push('row:delete');
      }),
      deleteMany: vi.fn(async ({ where }: { where: Where }) => {
        const row = find(where);
        if (row) rows.delete(row.id);
        calls.push('row:deleteMany');
        return { count: row ? 1 : 0 };
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        const row = find(where);
        if (row) Object.assign(row, data);
        calls.push('row:updateMany');
        return { count: row ? 1 : 0 };
      }),
    },
  };
  const storage = {
    uploadSanitized: vi.fn(async (_file: unknown, prefix: string) => {
      calls.push('upload');
      return `${prefix}.jpg`;
    }),
    deletePrefix: vi.fn(async (prefix: string) => {
      calls.push(`deletePrefix:${prefix}`);
    }),
    deleteObject: vi.fn(async (key: string) => {
      calls.push(`deleteObject:${key}`);
    }),
  };
  const service = new VendorCatalogService(prisma as never, storage as never);
  /** Puts a row straight into the table, e.g. one that belongs to another vendor. */
  const seed = (row: Row): void => {
    rows.set(row.id, row);
  };
  return { service, prisma, storage, rows, calls, seed };
}

const otherVendorsItem = (): Row => ({
  id: 'cat_other',
  vendorId: 'ven_2',
  imageKey: 'vendors/ven_2/catalog/cat_other/original.jpg',
  name: 'Not yours',
  isActive: true,
});

describe('VendorCatalogService', () => {
  let deps: ReturnType<typeof makeDeps>;
  beforeEach(() => {
    deps = makeDeps();
  });

  describe('create', () => {
    it('should create an inactive row, upload, then store the key and go live together', async () => {
      const item = await deps.service.create('user_1', INPUT, image());

      expect(deps.calls).toEqual(['row:create active=false', 'upload', 'row:update active=true']);
      expect(item.imageKey).toBe(`vendors/ven_1/catalog/${item.id}/original.jpg`);
      expect(item.isActive).toBe(true);
      // `generate3d` waits for catalog:process and is not a column.
      expect(deps.prisma.catalogItem.create.mock.calls[0]?.[0].data).not.toHaveProperty(
        'generate3d',
      );
    });

    it('should drop only the row when the photo is rejected, since nothing reached R2', async () => {
      deps.storage.uploadSanitized.mockRejectedValueOnce(
        new InvalidFileTypeException('unrecognized or unsupported image format'),
      );

      await expect(deps.service.create('user_1', INPUT, image())).rejects.toBeInstanceOf(
        InvalidFileTypeException,
      );
      expect(deps.rows.size).toBe(0);
      expect(deps.storage.deletePrefix).not.toHaveBeenCalled();
    });

    it('should remove uploaded objects and the row when a later step fails', async () => {
      deps.prisma.catalogItem.update.mockRejectedValueOnce(new Error('database down'));

      await expect(deps.service.create('user_1', INPUT, image())).rejects.toThrow('database down');
      expect(deps.rows.size).toBe(0);
      expect(deps.calls).toContain('deletePrefix:vendors/ven_1/catalog/cat_1/');
    });

    it('should keep the original error when the cleanup also fails', async () => {
      deps.storage.uploadSanitized.mockRejectedValueOnce(new Error('R2 unavailable'));
      deps.storage.deletePrefix.mockRejectedValueOnce(new Error('list failed too'));

      await expect(deps.service.create('user_1', INPUT, image())).rejects.toThrow('R2 unavailable');
      // The row the cleanup could not remove is still inactive, so it is never shown as live.
      expect([...deps.rows.values()].map((row) => row.isActive)).toEqual([false]);
    });
  });

  describe('tenant isolation', () => {
    beforeEach(() => {
      deps.seed(otherVendorsItem());
    });

    it('should answer another vendor’s item like a missing one on every route', async () => {
      await expect(deps.service.get('user_1', 'cat_other')).rejects.toBeInstanceOf(
        CatalogItemNotFoundException,
      );
      await expect(
        deps.service.replace('user_1', 'cat_other', INPUT, image()),
      ).rejects.toBeInstanceOf(CatalogItemNotFoundException);
      await expect(
        deps.service.patch('user_1', 'cat_other', { inStock: false }),
      ).rejects.toBeInstanceOf(CatalogItemNotFoundException);
      await expect(deps.service.remove('user_1', 'cat_other')).rejects.toBeInstanceOf(
        CatalogItemNotFoundException,
      );
    });

    it('should leave another vendor’s item and photos untouched', async () => {
      await deps.service.remove('user_1', 'cat_other').catch(() => undefined);
      await deps.service.patch('user_1', 'cat_other', { inStock: false }).catch(() => undefined);

      expect(deps.rows.get('cat_other')).toMatchObject({ isActive: true, name: 'Not yours' });
      expect(deps.storage.deletePrefix).not.toHaveBeenCalled();
      expect(deps.storage.uploadSanitized).not.toHaveBeenCalled();
    });

    it('should list only the caller’s items', async () => {
      const mine = await deps.service.create('user_1', INPUT, image());

      const { items, meta } = await deps.service.list('user_1', { page: 1, pageSize: 20 });

      expect(items.map((item) => item.id)).toEqual([mine.id]);
      expect(meta.total).toBe(1);
    });
  });

  it('should refuse writes for a deactivated vendor but still list', async () => {
    const inactive = makeDeps({ vendorId: 'ven_1', isActive: false });

    await expect(inactive.service.create('user_1', INPUT, image())).rejects.toBeInstanceOf(
      VendorInactiveException,
    );
    await expect(inactive.service.list('user_1', { page: 1, pageSize: 20 })).resolves.toMatchObject(
      { items: [] },
    );
  });

  it('should refuse an account with no vendor', async () => {
    await expect(deps.service.get('user_2', 'cat_1')).rejects.toBeInstanceOf(
      VendorNotFoundException,
    );
  });

  it('should delete the photos before the row', async () => {
    const item = await deps.service.create('user_1', INPUT, image());
    deps.calls.length = 0;

    await deps.service.remove('user_1', item.id);

    expect(deps.calls).toEqual([`deletePrefix:vendors/ven_1/catalog/${item.id}/`, 'row:delete']);
  });

  describe('replace (PUT)', () => {
    it('should reset fields it is not sent and keep the photo when none is sent', async () => {
      const item = await deps.service.create('user_1', { ...INPUT, description: 'Soft' }, image());

      const replaced = await deps.service.replace('user_1', item.id, INPUT, undefined);

      expect(replaced.description).toBeNull();
      expect(replaced.imageKey).toBe(item.imageKey);
      expect(deps.storage.deleteObject).not.toHaveBeenCalled();
      // Without a photo the key is not written at all, so it cannot undo another request's photo.
      const lastUpdate = deps.prisma.catalogItem.update.mock.calls.at(-1)?.[0];
      expect(lastUpdate?.data).not.toHaveProperty('imageKey');
    });

    it('should refuse with 409 and remove its upload when another request changed the photo', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      const newKey = `vendors/ven_1/catalog/${item.id}/original.png`;
      deps.storage.uploadSanitized.mockImplementationOnce(async () => {
        // Another PUT saves its photo while this one is uploading.
        const row = deps.rows.get(item.id);
        if (row) row.imageKey = `vendors/ven_1/catalog/${item.id}/original.webp`;
        return newKey;
      });

      await expect(deps.service.replace('user_1', item.id, INPUT, image())).rejects.toMatchObject({
        code: 'CATALOG_ITEM_CHANGED',
      });
      expect(deps.storage.deleteObject).toHaveBeenCalledWith(newKey);
      expect(deps.rows.get(item.id)?.imageKey).toBe(
        `vendors/ven_1/catalog/${item.id}/original.webp`,
      );
    });

    it('should keep the photo when the request that won saved the same key', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      const pngKey = `vendors/ven_1/catalog/${item.id}/original.png`;
      deps.storage.uploadSanitized.mockImplementationOnce(async () => {
        // Another PUT with a PNG saves first; both uploads wrote the same object.
        const row = deps.rows.get(item.id);
        if (row) row.imageKey = pngKey;
        return pngKey;
      });

      await expect(deps.service.replace('user_1', item.id, INPUT, image())).rejects.toBeInstanceOf(
        CatalogItemChangedException,
      );
      expect(deps.storage.deleteObject).not.toHaveBeenCalledWith(pngKey);
      expect(deps.rows.get(item.id)?.imageKey).toBe(pngKey);
    });

    it('should answer 404 and remove its upload when the item was deleted meanwhile', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      deps.storage.uploadSanitized.mockImplementationOnce(async () => {
        // A DELETE removes the folder and the row while this same-format upload is in flight.
        deps.rows.delete(item.id);
        return item.imageKey;
      });

      await expect(deps.service.replace('user_1', item.id, INPUT, image())).rejects.toBeInstanceOf(
        CatalogItemNotFoundException,
      );
      expect(deps.storage.deleteObject).toHaveBeenCalledWith(item.imageKey);
    });

    it('should not delete the old photo once the row points back at it', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      deps.storage.uploadSanitized.mockResolvedValueOnce(
        `vendors/ven_1/catalog/${item.id}/original.png`,
      );
      deps.prisma.catalogItem.updateMany.mockImplementationOnce(async ({ where, data }) => {
        const row = deps.rows.get(String(where.id));
        if (row) Object.assign(row, data, { imageKey: item.imageKey }); // a later JPEG PUT saved
        return { count: row ? 1 : 0 };
      });

      await deps.service.replace('user_1', item.id, INPUT, image());

      expect(deps.storage.deleteObject).not.toHaveBeenCalledWith(item.imageKey);
    });

    it('should keep its upload when the save fails and the row cannot be read', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      deps.storage.uploadSanitized.mockImplementationOnce(async () => {
        deps.prisma.catalogItem.findFirst.mockRejectedValueOnce(new Error('database down'));
        return `vendors/ven_1/catalog/${item.id}/original.png`;
      });
      deps.prisma.catalogItem.updateMany.mockRejectedValueOnce(new Error('write failed'));

      await expect(deps.service.replace('user_1', item.id, INPUT, image())).rejects.toThrow(
        'write failed',
      );
      // Without the row, the object may be the one it points at: an orphan is the safe outcome.
      expect(deps.storage.deleteObject).not.toHaveBeenCalled();
    });

    it('should put an item left without a photo live with its first photo', async () => {
      deps.seed({ id: 'cat_bare', vendorId: 'ven_1', imageKey: '', name: 'Bare', isActive: false });

      const replaced = await deps.service.replace('user_1', 'cat_bare', INPUT, image());

      expect(replaced).toMatchObject({ isActive: true });
      expect(replaced.imageKey).toBe('vendors/ven_1/catalog/cat_bare/original.jpg');
    });

    it('should delete the old photo when the new one has another key', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      const newKey = `vendors/ven_1/catalog/${item.id}/original.png`;
      deps.storage.uploadSanitized.mockResolvedValueOnce(newKey);

      const replaced = await deps.service.replace('user_1', item.id, INPUT, image());

      expect(replaced.imageKey).toBe(newKey);
      expect(deps.storage.deleteObject).toHaveBeenCalledWith(item.imageKey);
    });

    it('should still succeed when the old photo cannot be deleted', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      deps.storage.uploadSanitized.mockResolvedValueOnce(`vendors/ven_1/catalog/${item.id}/x.png`);
      deps.storage.deleteObject.mockRejectedValueOnce(new Error('R2 blip'));

      await expect(deps.service.replace('user_1', item.id, INPUT, image())).resolves.toMatchObject({
        imageKey: `vendors/ven_1/catalog/${item.id}/x.png`,
      });
    });

    it('should delete the new photo when the row cannot be saved', async () => {
      const item = await deps.service.create('user_1', INPUT, image());
      const newKey = `vendors/ven_1/catalog/${item.id}/original.png`;
      deps.storage.uploadSanitized.mockResolvedValueOnce(newKey);
      deps.prisma.catalogItem.updateMany.mockRejectedValueOnce(new Error('database down'));

      await expect(deps.service.replace('user_1', item.id, INPUT, image())).rejects.toThrow(
        'database down',
      );
      expect(deps.storage.deleteObject).toHaveBeenCalledWith(newKey);
      expect(deps.storage.deleteObject).not.toHaveBeenCalledWith(item.imageKey);
    });
  });

  describe('patch', () => {
    it('should change only the fields sent', async () => {
      const item = await deps.service.create('user_1', INPUT, image());

      const patched = await deps.service.patch('user_1', item.id, { inStock: false });

      expect(patched).toMatchObject({ inStock: false, name: 'Linen shirt', price: '49.90' });
    });

    it('should refuse a body that only carries generate3d', async () => {
      const item = await deps.service.create('user_1', INPUT, image());

      await expect(
        deps.service.patch('user_1', item.id, { generate3d: true }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('toCatalogItemResponse', () => {
  const row: CatalogItemRow = {
    id: 'cat_1',
    name: 'Linen shirt',
    description: null,
    category: 'TOP',
    style: null,
    price: new Prisma.Decimal('49.9'),
    currency: 'USD',
    productUrl: 'https://shop.example/linen',
    imageKey: 'vendors/ven_1/catalog/cat_1/original.jpg',
    primaryColor: null,
    availableSizes: ['S'],
    inStock: true,
    estimatedDeliveryDays: null,
    isActive: true,
    asset3D: null,
  };

  it('should sign the photo, never return the key, and format money as a string', async () => {
    const response = await toCatalogItemResponse(row, async (key) => `https://signed/${key}`);

    expect(response.price).toBe('49.90');
    expect(response.imageUrl).toBe('https://signed/vendors/ven_1/catalog/cat_1/original.jpg');
    expect(response).not.toHaveProperty('imageKey');
    expect(response).not.toHaveProperty('vendorId');
    expect(response.has3dAsset).toBe(false);
  });

  it('should report a photo-less row as having no image URL', async () => {
    const sign = vi.fn();

    const response = await toCatalogItemResponse({ ...row, imageKey: '' }, sign);

    expect(response.imageUrl).toBeNull();
    expect(sign).not.toHaveBeenCalled();
  });
});
