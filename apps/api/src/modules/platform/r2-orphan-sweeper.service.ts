import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseOrphanSweepMode, type OrphanSweepMode } from '../../config/platform.config';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import {
  ORPHAN_BREAKER_MAX_RATIO,
  ORPHAN_BREAKER_MIN_SAMPLE,
  ORPHAN_DELETE_CHUNK,
  ORPHAN_MAX_DELETES_PER_RUN,
  ORPHAN_OBJECT_MIN_AGE_MS,
} from './platform.constants';
import { parseUserObjectKey, type UserObjectKey } from './user-object-key';

/** Limits a sweep to some accounts: for tests and one-off repairs, never set by the nightly run. */
export interface SweepScope {
  readonly userIds?: readonly string[];
}

export interface OrphanSweepLimits {
  readonly maxDeletes: number;
  readonly breakerMinSample: number;
  readonly breakerMaxRatio: number;
}

export interface OrphanSweepResult {
  /** Old, recognised objects whose owner was checked. */
  readonly scanned: number;
  readonly mode: OrphanSweepMode;
  /** Unowned objects found (in `dry-run`: what `delete` would remove). */
  readonly orphansFound: number;
  readonly orphansDeleted: number;
  /** Old objects under `users/` whose key matches no known shape; never deleted. */
  readonly unrecognised: number;
  /** True when the per-run cap stopped the walk; the remainder is picked up next run. */
  readonly capped: boolean;
}

const SAFE_ID = /^[A-Za-z0-9_-]+$/;
/** Statuses in which a row's files are still arriving, so nothing in its folder can be judged yet. */
const GARMENT_IN_FLIGHT = new Set(['UPLOADING', 'PROCESSING']);
const AVATAR_IN_FLIGHT = new Set(['PENDING', 'GENERATING']);

/**
 * Pass 2 of `assets:sweep-orphans` (DATA_LIFECYCLE.md §5): finds R2 objects under `users/` that no row
 * owns and deletes them. Every other cleanup starts from a row; this one starts from the bucket, because
 * a crash between "upload" and "write the key" or a render that was superseded leaves files no row
 * will ever mention again.
 *
 * Deleting is the one thing here that cannot be undone, so each step is conservative:
 * - an object is judged only after a day, and one with no modification time is never judged;
 * - the owner is found from the id in the key path (primary-key lookups, no table scans), and the key
 *   counts as owned only if a row stores that exact string, so a key under the wrong user or an old
 *   file name in a live folder is an orphan;
 * - the whole folder of a row that is still being built (garment UPLOADING/PROCESSING, avatar
 *   PENDING/GENERATING, try-on with a queued or running job) is left alone;
 * - a key of an unknown shape is counted and kept;
 * - orphans are collected first, a circuit breaker can stop the run before any delete, each chunk is
 *   re-checked immediately before it is deleted, and one run deletes at most a fixed number.
 *
 * Logs and errors carry counts, never keys. Safe to run again.
 */
@Injectable()
export class R2OrphanSweeper {
  private readonly logger = new Logger(R2OrphanSweeper.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
  ) {}

  async sweep(
    now: Date,
    scope: SweepScope = {},
    limits: Partial<OrphanSweepLimits> = {},
  ): Promise<OrphanSweepResult> {
    const { maxDeletes, breakerMinSample, breakerMaxRatio }: OrphanSweepLimits = {
      maxDeletes: ORPHAN_MAX_DELETES_PER_RUN,
      breakerMinSample: ORPHAN_BREAKER_MIN_SAMPLE,
      breakerMaxRatio: ORPHAN_BREAKER_MAX_RATIO,
      ...limits,
    };
    const mode = parseOrphanSweepMode(this.config.get<string>('platform.orphanSweepMode'));
    if (mode === 'off') {
      return {
        scanned: 0,
        mode,
        orphansFound: 0,
        orphansDeleted: 0,
        unrecognised: 0,
        capped: false,
      };
    }
    const cutoff = now.getTime() - ORPHAN_OBJECT_MIN_AGE_MS;

    let scanned = 0;
    let unrecognised = 0;
    let capped = false;
    const orphans: UserObjectKey[] = [];

    walk: for (const prefix of prefixesFor(scope)) {
      for await (const page of this.storage.listObjects(prefix)) {
        const judged: UserObjectKey[] = [];
        for (const object of page) {
          // Unknown age is kept: deleting on a guess is the one mistake that cannot be undone.
          if (object.lastModified === undefined || object.lastModified.getTime() >= cutoff)
            continue;
          const parsed = parseUserObjectKey(object.key);
          if (parsed) judged.push(parsed);
          else unrecognised += 1;
        }
        scanned += judged.length;
        orphans.push(...(await this.findOrphans(judged)));
        if (orphans.length > maxDeletes) {
          capped = true;
          orphans.length = maxDeletes;
          break walk;
        }
      }
    }

    if (unrecognised > 0) {
      this.logger.warn(
        `R2 orphan sweep skipped ${unrecognised} object(s) with an unknown key shape`,
      );
    }
    if (scanned >= breakerMinSample && orphans.length / scanned > breakerMaxRatio) {
      throw new Error(
        `R2 orphan sweep refused to delete ${orphans.length} of ${scanned} scanned objects: ` +
          'that many unowned objects points at a wrong database or a leaking code path',
      );
    }

    const orphansFound = orphans.length;
    if (mode === 'dry-run') {
      this.logger.log(
        `R2 orphan sweep (dry-run) judged ${scanned} object(s), would delete ${orphansFound}; ` +
          'set ORPHAN_SWEEP_MODE=delete to enable deletion',
      );
      return { scanned, mode, orphansFound, orphansDeleted: 0, unrecognised, capped };
    }

    let orphansDeleted = 0;
    for (let i = 0; i < orphans.length; i += ORPHAN_DELETE_CHUNK) {
      // Rows may have changed since the first look; whatever gained an owner is kept.
      const stillOrphans = await this.findOrphans(orphans.slice(i, i + ORPHAN_DELETE_CHUNK));
      orphansDeleted += await this.storage.deleteObjects(stillOrphans.map((o) => o.key));
    }
    if (capped) {
      this.logger.warn(
        `R2 orphan sweep hit its cap of ${maxDeletes}; the rest waits for the next run`,
      );
    }
    this.logger.log(
      `R2 orphan sweep judged ${scanned} object(s), found ${orphansFound}, deleted ${orphansDeleted}`,
    );
    return { scanned, mode, orphansFound, orphansDeleted, unrecognised, capped };
  }

  /** The subset of `objects` that no row owns. One primary-key query per table per call. */
  private async findOrphans(objects: readonly UserObjectKey[]): Promise<UserObjectKey[]> {
    if (objects.length === 0) return [];
    const ids = (kind: UserObjectKey['kind']): string[] => [
      ...new Set(objects.filter((o) => o.kind === kind).map((o) => o.entityId)),
    ];
    const garmentIds = ids('garment');
    const avatarIds = ids('avatar');
    const outfitIds = ids('outfit');
    const tryOns = objects.filter((o) => o.kind === 'try-on');
    const tryOnJobIds = [...new Set(tryOns.map((o) => ('jobId' in o ? o.jobId : '')))];

    const tryOnOutfitsByUser = new Map<string, Set<string>>();
    for (const o of tryOns) {
      const set = tryOnOutfitsByUser.get(o.userId) ?? new Set<string>();
      set.add(o.entityId);
      tryOnOutfitsByUser.set(o.userId, set);
    }

    const [garments, assets3d, avatars, outfits, renders, activeJobs] = await Promise.all([
      garmentIds.length === 0
        ? []
        : this.prisma.garment.findMany({
            where: { id: { in: garmentIds } },
            select: {
              id: true,
              userId: true,
              status: true,
              originalImageKey: true,
              processedImageKey: true,
              thumbnailKey: true,
            },
          }),
      garmentIds.length === 0
        ? []
        : this.prisma.garment3DAsset.findMany({
            where: { garmentId: { in: garmentIds } },
            select: { meshKey: true, textureKey: true, thumbnailKey: true },
          }),
      avatarIds.length === 0
        ? []
        : this.prisma.avatar.findMany({
            where: { id: { in: avatarIds } },
            select: { id: true, userId: true, status: true, meshKey: true, thumbnailKey: true },
          }),
      outfitIds.length === 0
        ? []
        : this.prisma.outfit.findMany({
            where: { id: { in: outfitIds } },
            select: { previewKey: true },
          }),
      tryOns.length === 0
        ? []
        : this.prisma.tryOnRender.findMany({
            where: {
              OR: [...tryOnOutfitsByUser].map(([userId, outfitSet]) => ({
                userId,
                outfitId: { in: [...outfitSet] },
              })),
            },
            select: { previewKey: true, sceneKey: true, thumbnailKey: true },
          }),
      tryOnJobIds.length === 0
        ? []
        : this.prisma.processingJob.findMany({
            where: { id: { in: tryOnJobIds }, status: { in: ['QUEUED', 'PROCESSING'] } },
            select: { id: true },
          }),
    ]);

    const owned = new Set<string>();
    const add = (...keys: Array<string | null>): void => {
      for (const key of keys) if (key) owned.add(key);
    };
    // "<userId>/<id>" of rows still being built; the owner is part of the match.
    const building = new Set<string>();
    for (const g of garments) {
      add(g.originalImageKey, g.processedImageKey, g.thumbnailKey);
      if (GARMENT_IN_FLIGHT.has(g.status)) building.add(`garment/${g.userId}/${g.id}`);
    }
    for (const a of assets3d) add(a.meshKey, a.textureKey, a.thumbnailKey);
    for (const a of avatars) {
      add(a.meshKey, a.thumbnailKey);
      if (AVATAR_IN_FLIGHT.has(a.status)) building.add(`avatar/${a.userId}/${a.id}`);
    }
    for (const o of outfits) add(o.previewKey);
    for (const r of renders) add(r.previewKey, r.sceneKey, r.thumbnailKey);
    const activeJobIds = new Set(activeJobs.map((j) => j.id));

    return objects.filter((o) => {
      if (owned.has(o.key)) return false;
      if (o.kind === 'try-on') return !activeJobIds.has(o.jobId);
      return !building.has(`${o.kind}/${o.userId}/${o.entityId}`);
    });
  }
}

function prefixesFor(scope: SweepScope): string[] {
  if (!scope.userIds) return ['users/'];
  return scope.userIds.map((id) => {
    if (!SAFE_ID.test(id)) throw new Error('Refusing to build an R2 prefix from an odd id');
    return `users/${id}/`;
  });
}
