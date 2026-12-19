import { Injectable, Logger } from '@nestjs/common';
import {
  PREFERENCE_KEY,
  parseStoredPreferences,
  type OutfitRecommendData,
  type SnapshotPreferences,
} from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  MAX_RESULTS,
  RECENT_OUTFIT_DAYS,
  SNAPSHOT_GARMENT_CAP,
  SNAPSHOT_MAX_BYTES,
} from './recommendation.constants';
import { takeGarmentsWithinBudget } from './snapshot-budget';

const PREFERENCE_KEYS: readonly string[] = Object.values(PREFERENCE_KEY);
const DAY_MS = 24 * 60 * 60 * 1000;

/** What a run is about: the day's own suggestions, or one calendar event. */
export type RecommendationContext = Pick<
  OutfitRecommendData,
  'requestType' | 'date' | 'occasion' | 'calendarEventId' | 'weather'
>;

/** The daily run: today (UTC), no occasion, no event, no weather. */
export function dailyContext(now: Date): RecommendationContext {
  return {
    requestType: 'DAILY',
    date: now.toISOString().slice(0, 10),
    occasion: null,
    calendarEventId: null,
    weather: null,
  };
}

export interface RecommendationInput {
  readonly data: OutfitRecommendData;
  /** READY garments described in `data` (after the cap); zero means there is nothing to recommend. */
  readonly garmentCount: number;
}

/**
 * Builds the context snapshot sent to the worker, which never queries the database (registry §3.6).
 * It reads exactly four things: skin tone, two preference keys, READY garment attributes, and the
 * last two weeks of worn outfits. Body metrics, photos and storage keys are never selected.
 */
@Injectable()
export class RecommendationInputService {
  private readonly logger = new Logger(RecommendationInputService.name);

  constructor(private readonly prisma: PrismaService) {}

  async build(
    userId: string,
    now: Date,
    context: RecommendationContext = dailyContext(now),
  ): Promise<RecommendationInput> {
    const since = new Date(now.getTime() - RECENT_OUTFIT_DAYS * DAY_MS);
    const [user, preferences, garments, worn] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { skinTone: true } }),
      this.loadPreferences(userId),
      this.prisma.garment.findMany({
        where: { userId, status: 'READY' },
        orderBy: [{ lastWornAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        take: SNAPSHOT_GARMENT_CAP,
        select: {
          id: true,
          category: true,
          style: true,
          season: true,
          primaryColor: true,
          secondaryColor: true,
          colorPalette: true,
          fabric: true,
          tags: true,
          wearCount: true,
          lastWornAt: true,
          isFavorite: true,
        },
      }),
      this.prisma.outfitHistory.findMany({
        where: { userId, wornAt: { gte: since } },
        orderBy: { wornAt: 'desc' },
        select: {
          outfitId: true,
          wornAt: true,
          outfit: { select: { items: { select: { garmentId: true } } } },
        },
      }),
    ]);

    const describedGarments = garments.map((g) => ({
      ...g,
      lastWornAt: g.lastWornAt?.toISOString() ?? null,
    }));

    const data: OutfitRecommendData = {
      requestType: context.requestType,
      date: context.date,
      occasion: context.occasion,
      calendarEventId: context.calendarEventId,
      weather: context.weather,
      constraints: {
        includeVendorItems: false,
        budget: null,
        currency: 'USD',
        maxResults: MAX_RESULTS,
      },
      user: {
        id: userId,
        skinTone: user?.skinTone ?? null,
        preferences,
      },
      garments: [],
      recentOutfits: worn.map((w) => ({
        outfitId: w.outfitId,
        garmentIds: w.outfit.items.flatMap((i) => (i.garmentId === null ? [] : [i.garmentId])),
        wornAt: w.wornAt.toISOString(),
      })),
      catalogCandidates: [],
    };

    // The payload must stay under the contract's size limit (CONTRACTS_AND_EVENTS.md §3.1). The worker has no
    // way to read a bigger one, so the snapshot is trimmed here, from the lowest-ranked garment up.
    const kept = takeGarmentsWithinBudget(data, describedGarments, SNAPSHOT_MAX_BYTES);
    if (kept.length < describedGarments.length) {
      this.logger.warn(
        `Snapshot trimmed to fit ${SNAPSHOT_MAX_BYTES} bytes: kept ${kept.length} of ${describedGarments.length} garments`,
      );
    }
    return { data: { ...data, garments: kept }, garmentCount: kept.length };
  }

  /**
   * The caller's stored style preferences in snapshot form (`preferredStyles`, `dislikedColors`; a list
   * nobody set is absent). Read through the parser `PUT /users/me/preferences` shares, so what the user
   * saved is exactly what the worker is told, and a malformed row is left out instead of forwarded.
   */
  async loadPreferences(userId: string): Promise<SnapshotPreferences> {
    const rows = await this.prisma.userPreference.findMany({
      where: { userId, key: { in: [...PREFERENCE_KEYS] } },
      select: { key: true, value: true },
    });
    return parseStoredPreferences(rows);
  }
}
