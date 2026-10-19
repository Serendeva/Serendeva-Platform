import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import { JOB_TYPES, outfitRecommendResultSchema, type GarmentCategory } from '@serendeva/types';
import { JobResultService } from '../../../infrastructure/queue/job-result.service';
import type { JobResultHandler } from '../../../infrastructure/queue/job-result-handler.interface';
import { DAILY_ENTITY_ID, MAX_RESULTS, MIN_OUTFIT_ITEMS } from './recommendation.constants';

type Job = { id: string; userId: string | null; entityId: string | null };
type SuggestedItem = { garmentId: string; category: GarmentCategory };

/**
 * Turns a worker's `outfit:recommend` result into real outfits, inside the job's transaction.
 * The worker is not trusted with identity: only the job owner's own READY garments survive, the
 * source is always WARDROBE (closet-only), and the request type comes from OUR job. The stored
 * `ProcessingJob.result` is then replaced by `{ outfitIds, modelVersion }`, so the raw worker
 * output (free-text reasoning included) is neither retained on the job nor reachable via it.
 *
 * Never throws on a bad result: a throw would roll back the job's terminal transition and leave
 * it PROCESSING forever. A bad result is logged and completes as "no suggestions".
 */
@Injectable()
export class OutfitRecommendResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.OUTFIT_RECOMMEND;
  private readonly logger = new Logger(OutfitRecommendResultHandler.name);

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: Job,
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const entityId = job.entityId ?? DAILY_ENTITY_ID;
    const parsed = outfitRecommendResultSchema.safeParse(rawResult);
    if (!parsed.success) {
      this.logger.error(`outfit:recommend job ${job.id}: result does not match the contract`);
      await this.storeResult(tx, job.id, [], 'unknown');
      return { entityId };
    }
    const { outfits, modelVersion } = parsed.data;
    if (job.userId === null) {
      this.logger.error(`outfit:recommend job ${job.id} has no owner; storing no outfits`);
      await this.storeResult(tx, job.id, [], modelVersion);
      return { entityId };
    }

    const candidates = outfits.slice(0, MAX_RESULTS);
    const owned = await this.ownedGarments(tx, job.userId, candidates);
    const requestType = entityId === DAILY_ENTITY_ID ? 'DAILY' : 'EVENT';

    const outfitIds: string[] = [];
    for (const outfit of candidates) {
      const items = this.validItems(outfit.items, owned);
      if (items.length < MIN_OUTFIT_ITEMS) continue;
      const created = await tx.outfit.create({
        data: {
          userId: job.userId,
          source: 'WARDROBE',
          occasion: outfit.occasion,
          matchScore: Math.min(100, Math.max(0, outfit.matchScore)),
          isGenerated: true,
          isSaved: false,
          reasoning: outfit.reasoning,
          modelVersion,
          requestType,
          items: {
            create: items.map((i) => ({ garmentId: i.garmentId, category: i.category })),
          },
        },
        select: { id: true },
      });
      outfitIds.push(created.id);
    }

    await this.storeResult(tx, job.id, outfitIds, modelVersion);
    return { entityId };
  }

  async onFailed(
    _tx: Prisma.TransactionClient,
    job: Job,
    _error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }> {
    // Nothing was created; the job's own error is shown through the sanitised job view.
    return { entityId: job.entityId ?? DAILY_ENTITY_ID };
  }

  /** The user's own READY garments among those named, with the category WE hold for each. */
  private async ownedGarments(
    tx: Prisma.TransactionClient,
    userId: string,
    outfits: ReadonlyArray<{ items: ReadonlyArray<{ garmentId: string | null }> }>,
  ): Promise<ReadonlyMap<string, GarmentCategory>> {
    const ids = [
      ...new Set(
        outfits.flatMap((o) => o.items.flatMap((i) => (i.garmentId ? [i.garmentId] : []))),
      ),
    ];
    if (ids.length === 0) return new Map();
    const rows = await tx.garment.findMany({
      where: { userId, status: 'READY', category: { not: null }, id: { in: ids } },
      select: { id: true, category: true },
    });
    const categories = new Map<string, GarmentCategory>();
    for (const row of rows) if (row.category !== null) categories.set(row.id, row.category);
    return categories;
  }

  /**
   * Closet items the user owns, each garment once, in the worker's order. The category comes from
   * OUR record of the garment: try-on renders each item by it, so a worker's mislabel must not stick.
   */
  private validItems(
    items: ReadonlyArray<{ garmentId: string | null }>,
    owned: ReadonlyMap<string, GarmentCategory>,
  ): SuggestedItem[] {
    const seen = new Set<string>();
    const valid: SuggestedItem[] = [];
    for (const item of items) {
      const category = item.garmentId === null ? undefined : owned.get(item.garmentId);
      if (item.garmentId === null || category === undefined || seen.has(item.garmentId)) continue;
      seen.add(item.garmentId);
      valid.push({ garmentId: item.garmentId, category });
    }
    return valid;
  }

  private async storeResult(
    tx: Prisma.TransactionClient,
    jobId: string,
    outfitIds: string[],
    modelVersion: string,
  ): Promise<void> {
    await tx.processingJob.update({
      where: { id: jobId },
      data: { result: { outfitIds, modelVersion } },
    });
  }
}
