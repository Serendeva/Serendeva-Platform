import { outfitRecommendDataSchema } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { dailyContext, RecommendationInputService } from '../recommendation-input.service';
import {
  RECENT_OUTFIT_DAYS,
  SNAPSHOT_GARMENT_CAP,
  SNAPSHOT_MAX_BYTES,
} from '../recommendation.constants';

const NOW = new Date('2026-10-19T09:30:00.000Z');
const USER = 'u_1';

const GARMENT = {
  id: 'g_1',
  category: 'TOP',
  style: 'CASUAL',
  season: ['SUMMER'],
  primaryColor: '#112233',
  secondaryColor: null,
  colorPalette: ['#112233'],
  fabric: 'cotton',
  tags: ['linen'],
  wearCount: 3,
  lastWornAt: new Date('2026-10-10T08:00:00.000Z'),
  isFavorite: true,
};

/**
 * Fake with ONLY the four tables a snapshot may read. Touching anything else (body metrics,
 * photos, avatars) would throw "undefined", so a stray read fails the test.
 */
function makePrisma(
  opts: {
    skinTone?: string | null;
    userMissing?: boolean;
    prefs?: Array<{ key: string; value: unknown }>;
    garments?: Array<typeof GARMENT>;
    history?: Array<{
      outfitId: string;
      wornAt: Date;
      outfit: { items: Array<{ garmentId: string | null }> };
    }>;
  } = {},
) {
  return {
    user: {
      findUnique: vi.fn(async (_args: unknown) =>
        opts.userMissing
          ? null
          : { skinTone: opts.skinTone === undefined ? '#c68642' : opts.skinTone },
      ),
    },
    userPreference: { findMany: vi.fn(async (_args: unknown) => opts.prefs ?? []) },
    garment: { findMany: vi.fn(async (_args: unknown) => opts.garments ?? [GARMENT]) },
    outfitHistory: { findMany: vi.fn(async (_args: unknown) => opts.history ?? []) },
  };
}

const make = (opts?: Parameters<typeof makePrisma>[0]) => {
  const prisma = makePrisma(opts);
  return { prisma, service: new RecommendationInputService(prisma as unknown as PrismaService) };
};

describe('RecommendationInputService.build', () => {
  it('produces a valid outfit:recommend payload for a daily run with no weather', async () => {
    const { service } = make();
    const { data } = await service.build(USER, NOW);
    expect(outfitRecommendDataSchema.parse(data)).toEqual(data);
    expect(data).toMatchObject({
      requestType: 'DAILY',
      date: '2026-10-19',
      occasion: null,
      calendarEventId: null,
      weather: null,
      constraints: { includeVendorItems: false, budget: null, currency: 'USD', maxResults: 5 },
    });
  });

  it('describes a calendar event when given its context, keeping the same snapshot of the user and closet', async () => {
    const { service } = make();
    const weather = { tempC: 29.5, condition: 'RAIN', isDaytime: true };
    const { data } = await service.build(USER, NOW, {
      requestType: 'EVENT',
      date: '2026-12-08',
      occasion: 'WORK',
      calendarEventId: 'evt_1',
      weather,
    });
    expect(outfitRecommendDataSchema.parse(data)).toEqual(data);
    expect(data).toMatchObject({
      requestType: 'EVENT',
      date: '2026-12-08',
      occasion: 'WORK',
      calendarEventId: 'evt_1',
      weather,
    });
    const daily = await service.build(USER, NOW);
    expect(data.garments).toEqual(daily.data.garments);
    expect(data.user).toEqual(daily.data.user);
  });

  it('keeps the daily payload the same byte for byte, in the same key order', async () => {
    const { service } = make();
    const implicit = await service.build(USER, NOW);
    const explicit = await service.build(USER, NOW, dailyContext(NOW));
    expect(JSON.stringify(explicit.data)).toBe(JSON.stringify(implicit.data));
    expect(Object.keys(implicit.data).slice(0, 5)).toEqual([
      'requestType',
      'date',
      'occasion',
      'calendarEventId',
      'weather',
    ]);
  });

  it('sends only skin tone and the two preference keys about the user', async () => {
    const { service, prisma } = make({
      prefs: [
        { key: 'preferred_styles', value: ['CASUAL'] },
        { key: 'disliked_colors', value: ['#ff0000'] },
      ],
    });
    const { data } = await service.build(USER, NOW);
    expect(data.user).toEqual({
      id: USER,
      skinTone: '#c68642',
      // the registry (CONTRACTS_AND_EVENTS.md 3.7) names these camelCase; the DB keys are snake_case
      preferences: { preferredStyles: ['CASUAL'], dislikedColors: ['#FF0000'] },
    });
    expect(prisma.userPreference.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER, key: { in: ['preferred_styles', 'disliked_colors'] } },
      }),
    );
  });

  it('leaves out a preference whose stored value is not in the shape the API writes, instead of forwarding it', async () => {
    const { service } = make({
      prefs: [
        { key: 'preferred_styles', value: 'CASUAL' },
        { key: 'disliked_colors', value: ['#00ff00'] },
      ],
    });
    const { data } = await service.build(USER, NOW);
    expect(data.user).toMatchObject({ preferences: { dislikedColors: ['#00FF00'] } });
    expect(data.user.preferences).not.toHaveProperty('preferredStyles');
  });

  it('loadPreferences reads the same two keys through the same parser', async () => {
    const { service, prisma } = make({
      prefs: [
        { key: 'preferred_styles', value: ['SPORTY'] },
        { key: 'disliked_colors', value: ['#aabbcc'] },
      ],
    });
    await expect(service.loadPreferences(USER)).resolves.toEqual({
      preferredStyles: ['SPORTY'],
      dislikedColors: ['#AABBCC'],
    });
    expect(prisma.userPreference.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER, key: { in: ['preferred_styles', 'disliked_colors'] } },
      }),
    );
  });

  it('still works for a user with no skin tone and no preferences', async () => {
    const { service } = make({ skinTone: null });
    const { data } = await service.build(USER, NOW);
    expect(data.user).toEqual({ id: USER, skinTone: null, preferences: {} });
  });

  it("describes only the caller's READY garments, capped, newest-worn first, with no storage keys", async () => {
    const { service, prisma } = make();
    const { data, garmentCount } = await service.build(USER, NOW);

    const call = prisma.garment.findMany.mock.calls[0]?.[0] as {
      where: unknown;
      take: number;
      orderBy: unknown;
      select: Record<string, unknown>;
    };
    expect(call.where).toEqual({ userId: USER, status: 'READY' });
    expect(call.take).toBe(SNAPSHOT_GARMENT_CAP);
    expect(call.orderBy).toEqual([
      { lastWornAt: { sort: 'desc', nulls: 'last' } },
      { createdAt: 'desc' },
    ]);
    expect(Object.keys(call.select).sort()).toEqual(
      [
        'category',
        'colorPalette',
        'fabric',
        'id',
        'isFavorite',
        'lastWornAt',
        'primaryColor',
        'season',
        'secondaryColor',
        'style',
        'tags',
        'wearCount',
      ].sort(),
    );
    expect(garmentCount).toBe(1);
    expect(data.garments).toEqual([{ ...GARMENT, lastWornAt: '2026-10-10T08:00:00.000Z' }]);
    expect(JSON.stringify(data)).not.toMatch(/ImageKey|thumbnailKey|users\//);
  });

  it('keeps the snapshot under the payload budget by dropping the oldest-ranked garments, whatever the tags hold', async () => {
    // The worker writes `tags`, `colorPalette` and `fabric`, and the contract does not bound them, so the
    // 200-garment cap alone cannot promise a size. 200 garments with 100 long tags each is about 440 KB.
    const heavyTags = Array.from({ length: 100 }, (_, i) => `a-rather-long-tag-number-${i}`);
    const garments = Array.from({ length: SNAPSHOT_GARMENT_CAP }, (_, i) => ({
      ...GARMENT,
      id: `g_${i}`,
      tags: heavyTags,
    }));
    const { service } = make({ garments });

    const { data, garmentCount } = await service.build(USER, NOW);

    expect(Buffer.byteLength(JSON.stringify(data))).toBeLessThanOrEqual(SNAPSHOT_MAX_BYTES);
    expect(garmentCount).toBeGreaterThan(0);
    expect(garmentCount).toBeLessThan(SNAPSHOT_GARMENT_CAP);
    expect(garmentCount).toBe(data.garments.length);
    // The query ranks best first, so the garments that stay are the leading ones, in the same order.
    expect(data.garments.map((g) => g.id)).toEqual(
      garments.slice(0, garmentCount).map((g) => g.id),
    );
    expect(outfitRecommendDataSchema.parse(data)).toEqual(data);
  });

  it('does not drop anything from a snapshot that already fits', async () => {
    const garments = Array.from({ length: SNAPSHOT_GARMENT_CAP }, (_, i) => ({
      ...GARMENT,
      id: `g_${i}`,
    }));
    const { service } = make({ garments });
    expect((await service.build(USER, NOW)).garmentCount).toBe(SNAPSHOT_GARMENT_CAP);
  });

  it('reports zero garments so the caller can skip the run', async () => {
    const { service } = make({ garments: [] });
    expect((await service.build(USER, NOW)).garmentCount).toBe(0);
  });

  it('lists what was worn in the last 14 days as outfit ids, garment ids and dates', async () => {
    const { service, prisma } = make({
      history: [
        {
          outfitId: 'o_1',
          wornAt: new Date('2026-10-17T07:00:00.000Z'),
          outfit: { items: [{ garmentId: 'g_1' }, { garmentId: null }, { garmentId: 'g_2' }] },
        },
      ],
    });
    const { data } = await service.build(USER, NOW);
    expect(data.recentOutfits).toEqual([
      { outfitId: 'o_1', garmentIds: ['g_1', 'g_2'], wornAt: '2026-10-17T07:00:00.000Z' },
    ]);
    const since = new Date(NOW.getTime() - RECENT_OUTFIT_DAYS * 24 * 60 * 60 * 1000);
    expect(prisma.outfitHistory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER, wornAt: { gte: since } } }),
    );
  });
});
