import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  buildPaginationMeta,
  type CreateCatalogItemInput,
  type ListCatalogQuery,
  type PaginationMeta,
  type PatchCatalogItemInput,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import {
  FileTooLargeException,
  InvalidFileTypeException,
} from '../../infrastructure/storage/storage.exceptions';
import { StorageService } from '../../infrastructure/storage/storage.service';
import type { CatalogItemRow } from './dto/catalog.dto';
import { CatalogItemNotFoundException } from './exceptions/catalog.exceptions';
import { VendorInactiveException, VendorNotFoundException } from './exceptions/vendor.exceptions';

const CATALOG_ITEM_SELECT = {
  id: true,
  name: true,
  description: true,
  category: true,
  style: true,
  price: true,
  currency: true,
  productUrl: true,
  imageKey: true,
  primaryColor: true,
  availableSizes: true,
  inStock: true,
  estimatedDeliveryDays: true,
  isActive: true,
  asset3D: { select: { id: true } },
} as const;

/** The R2 folder of one item (CONTRACTS_AND_EVENTS.md §3.8); every object of the item lives here. */
const itemFolder = (vendorId: string, itemId: string): string =>
  `vendors/${vendorId}/catalog/${itemId}/`;

/** Body fields stored as they are; `generate3d` waits for `catalog:process` (BL-058). */
function toColumns<T extends PatchCatalogItemInput>(input: T): Omit<T, 'generate3d'> {
  const { generate3d: _generate3d, ...columns } = input;
  return columns;
}

const isRejectedFile = (error: unknown): boolean =>
  error instanceof InvalidFileTypeException || error instanceof FileTooLargeException;

/**
 * A vendor's own catalog (API_DESIGN.md §9, BL-057). Every read and write is scoped to the caller's
 * vendor, so another vendor's item answers like a missing one. Photos go through the same sanitising
 * upload as garments; the row exists before its photo, and the photo is removed before its row.
 */
@Injectable()
export class VendorCatalogService {
  private readonly logger = new Logger(VendorCatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async create(
    userId: string,
    input: CreateCatalogItemInput,
    image: Express.Multer.File,
  ): Promise<CatalogItemRow> {
    const vendorId = await this.vendorIdFor(userId, { forWrite: true });
    // Record-before-upload (DATA_LIFECYCLE.md §2). The row starts inactive with no photo and goes
    // live in the same update that stores the key, so a row left by a failure is never shown as live.
    const { id } = await this.prisma.catalogItem.create({
      data: { vendorId, imageKey: '', ...toColumns(input), isActive: false },
      select: { id: true },
    });
    try {
      const imageKey = await this.storage.uploadSanitized(
        image,
        `${itemFolder(vendorId, id)}original`,
      );
      return await this.prisma.catalogItem.update({
        where: { id, vendorId },
        data: { imageKey, isActive: true },
        select: CATALOG_ITEM_SELECT,
      });
    } catch (error) {
      await this.discardFailedCreate(vendorId, id, { wasUploaded: !isRejectedFile(error) });
      throw error;
    }
  }

  async list(
    userId: string,
    query: ListCatalogQuery,
  ): Promise<{ items: CatalogItemRow[]; meta: PaginationMeta }> {
    const vendorId = await this.vendorIdFor(userId);
    const where = {
      vendorId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
    };
    const [items, total] = await Promise.all([
      this.prisma.catalogItem.findMany({
        where,
        select: CATALOG_ITEM_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.catalogItem.count({ where }),
    ]);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async get(userId: string, itemId: string): Promise<CatalogItemRow> {
    const vendorId = await this.vendorIdFor(userId);
    return this.findOwned(vendorId, itemId);
  }

  /**
   * `PUT`: every field is replaced (fields left out take their schema defaults). A new photo is
   * optional; without one the stored photo is not touched. A photo is written to the item's
   * `original.<ext>` (CONTRACTS_AND_EVENTS.md §3.8), so one in the same format replaces the old
   * object in place, before the row is saved: a PUT that then fails has still changed the photo.
   * One in another format gets a new key, and the old object is removed once the row points away.
   */
  async replace(
    userId: string,
    itemId: string,
    input: CreateCatalogItemInput,
    image: Express.Multer.File | undefined,
  ): Promise<CatalogItemRow> {
    const vendorId = await this.vendorIdFor(userId, { forWrite: true });
    const { imageKey: oldImageKey } = await this.findOwned(vendorId, itemId);
    const columns = {
      description: null,
      style: null,
      primaryColor: null,
      estimatedDeliveryDays: null,
      ...toColumns(input),
    };
    if (!image) {
      return this.prisma.catalogItem.update({
        where: { id: itemId, vendorId },
        data: columns,
        select: CATALOG_ITEM_SELECT,
      });
    }

    const imageKey = await this.storage.uploadSanitized(
      image,
      `${itemFolder(vendorId, itemId)}original`,
    );
    let savedCount: number;
    try {
      ({ count: savedCount } = await this.prisma.catalogItem.updateMany({
        // Saved only while the row still has the photo read above. If another PUT changed it in
        // the meantime, this one must not point the row at an object that request may delete.
        where: { id: itemId, vendorId, imageKey: oldImageKey },
        // An item left without a photo by a failed create goes live with its first photo.
        data: { ...columns, imageKey, ...(oldImageKey ? {} : { isActive: true }) },
      }));
    } catch (error) {
      if (imageKey !== oldImageKey) await this.deleteObjectQuietly(imageKey);
      throw error;
    }
    if (savedCount === 0) {
      if (imageKey !== oldImageKey) await this.deleteObjectQuietly(imageKey);
      await this.findOwned(vendorId, itemId); // 404 when the item was deleted meanwhile
      throw new ConflictException(
        "The item's photo was changed by another request. Load the item again and retry.",
      );
    }
    // The change is saved; failing to remove the replaced photo must not turn that into an error.
    if (oldImageKey && imageKey !== oldImageKey) await this.deleteObjectQuietly(oldImageKey);
    return this.findOwned(vendorId, itemId);
  }

  /** `PATCH`: only the fields sent change (stock, price and the like). */
  async patch(
    userId: string,
    itemId: string,
    input: PatchCatalogItemInput,
  ): Promise<CatalogItemRow> {
    const columns = toColumns(input);
    // `generate3d` alone passes the schema but changes nothing that is stored.
    if (Object.keys(columns).length === 0) {
      throw new BadRequestException('Provide at least one field to update');
    }
    const vendorId = await this.vendorIdFor(userId, { forWrite: true });
    await this.findOwned(vendorId, itemId);
    return this.prisma.catalogItem.update({
      where: { id: itemId, vendorId },
      data: columns,
      select: CATALOG_ITEM_SELECT,
    });
  }

  async remove(userId: string, itemId: string): Promise<void> {
    const vendorId = await this.vendorIdFor(userId, { forWrite: true });
    await this.findOwned(vendorId, itemId);
    // R2 objects first, row second (DATA_LIFECYCLE.md §5): a dangling row is visible, an orphaned
    // object is not.
    await this.storage.deletePrefix(itemFolder(vendorId, itemId));
    await this.prisma.catalogItem.delete({ where: { id: itemId, vendorId } });
  }

  private async vendorIdFor(
    userId: string,
    { forWrite = false }: { readonly forWrite?: boolean } = {},
  ): Promise<string> {
    const membership = await this.prisma.vendorMember.findUnique({
      where: { userId },
      select: { vendorId: true, vendor: { select: { isActive: true } } },
    });
    if (!membership) throw new VendorNotFoundException();
    if (forWrite && !membership.vendor.isActive) throw new VendorInactiveException();
    return membership.vendorId;
  }

  private async findOwned(vendorId: string, itemId: string): Promise<CatalogItemRow> {
    const item = await this.prisma.catalogItem.findFirst({
      where: { id: itemId, vendorId },
      select: CATALOG_ITEM_SELECT,
    });
    if (!item) throw new CatalogItemNotFoundException();
    return item;
  }

  /**
   * Removes what a failed create left. Cleanup errors are logged, never thrown, so the caller still
   * sees the original error. A rejected file never reached R2, so only the row goes.
   */
  private async discardFailedCreate(
    vendorId: string,
    itemId: string,
    { wasUploaded }: { readonly wasUploaded: boolean },
  ): Promise<void> {
    try {
      if (wasUploaded) await this.storage.deletePrefix(itemFolder(vendorId, itemId));
      await this.prisma.catalogItem.deleteMany({ where: { id: itemId, vendorId } });
    } catch (cleanupError) {
      this.logger.error(
        `Could not clean up catalog item ${itemId} after a failed create; it stays inactive`,
        cleanupError instanceof Error ? cleanupError.stack : String(cleanupError),
      );
    }
  }

  private async deleteObjectQuietly(key: string): Promise<void> {
    try {
      await this.storage.deleteObject(key);
    } catch (error) {
      this.logger.error(
        `Could not delete replaced catalog photo ${key}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
