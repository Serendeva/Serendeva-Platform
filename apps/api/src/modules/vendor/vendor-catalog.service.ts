import { BadRequestException, Injectable, Logger } from '@nestjs/common';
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
import {
  CatalogItemChangedException,
  CatalogItemNotFoundException,
} from './exceptions/catalog.exceptions';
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
   * If another request changed the photo meanwhile, nothing is saved (409 `CATALOG_ITEM_CHANGED`).
   * Cleanup reads the row before deleting and skips the object it points at. A request that saves
   * in the instant between that read and the delete can still lose its photo; closing that needs
   * one key per upload (a change to the §3.8 key layout). Two PUTs in the same format both save
   * (the guard key does not change): last writer wins, and fields and photo may come from either.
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
      try {
        await this.discardUnsavedUpload(vendorId, itemId, imageKey);
      } catch (cleanupError) {
        // Kept: an orphaned object is invisible, a row pointing at a deleted one is not.
        this.logger.error(
          `Could not check catalog item ${itemId}; keeping the unsaved photo ${imageKey}`,
          cleanupError instanceof Error ? cleanupError.stack : String(cleanupError),
        );
      }
      throw error;
    }
    if (savedCount === 0) {
      const current = await this.discardUnsavedUpload(vendorId, itemId, imageKey);
      if (!current) throw new CatalogItemNotFoundException(); // deleted meanwhile
      throw new CatalogItemChangedException();
    }
    const saved = await this.findOwned(vendorId, itemId);
    // The change is saved; failing to remove the replaced photo must not turn that into an error.
    // A later PUT in the old format may already point the row back at that key, so check first.
    if (oldImageKey && saved.imageKey !== oldImageKey) await this.deleteObjectQuietly(oldImageKey);
    return saved;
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

  /**
   * Removes an upload whose save did not happen, unless the item's row points at that key: photos
   * in the same format share a key, so another request may have saved this very object. Returns the
   * item's current photo key, or null when the item is gone (its upload is then removed too).
   */
  private async discardUnsavedUpload(
    vendorId: string,
    itemId: string,
    key: string,
  ): Promise<{ readonly imageKey: string } | null> {
    const current = await this.prisma.catalogItem.findFirst({
      where: { id: itemId, vendorId },
      select: { imageKey: true },
    });
    if (current?.imageKey !== key) await this.deleteObjectQuietly(key);
    return current;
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
