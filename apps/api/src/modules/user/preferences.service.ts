import { Injectable } from '@nestjs/common';
import {
  PREFERENCE_KEY,
  parseStoredPreferences,
  type PreferenceKey,
  type PreferencesResponse,
  type UpdatePreferencesInput,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';

const KEYS: readonly PreferenceKey[] = [
  PREFERENCE_KEY.PREFERRED_STYLES,
  PREFERENCE_KEY.DISLIKED_COLORS,
];

/**
 * Style preferences live in two `UserPreference` rows that the recommender snapshots. They are read
 * through the same parser the recommender uses (`parseStoredPreferences`), and consumer-private: every
 * query is keyed by the caller's own userId and no vendor/analytics route reads them.
 */
@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<PreferencesResponse> {
    const rows = await this.prisma.userPreference.findMany({
      where: { userId, key: { in: [...KEYS] } },
      select: { key: true, value: true, updatedAt: true },
    });
    const stored = parseStoredPreferences(rows);
    const latest = rows.reduce<Date | null>(
      (max, row) => (max === null || row.updatedAt > max ? row.updatedAt : max),
      null,
    );
    return {
      preferredStyles: stored.preferredStyles ?? [],
      dislikedColors: stored.dislikedColors ?? [],
      updatedAt: latest?.toISOString() ?? null,
    };
  }

  /**
   * A list in `input` replaces the stored one wholesale (an empty list removes its row, so "no
   * preference" is always "no row"); a list left out is untouched. All writes commit together.
   */
  async update(userId: string, input: UpdatePreferencesInput): Promise<PreferencesResponse> {
    const changes: ReadonlyArray<readonly [PreferenceKey, string[] | undefined]> = [
      [PREFERENCE_KEY.PREFERRED_STYLES, input.preferredStyles],
      [PREFERENCE_KEY.DISLIKED_COLORS, input.dislikedColors],
    ];
    const operations = changes.flatMap(([key, list]) => {
      if (list === undefined) return [];
      return [
        list.length === 0
          ? this.prisma.userPreference.deleteMany({ where: { userId, key } })
          : this.prisma.userPreference.upsert({
              where: { userId_key: { userId, key } },
              create: { userId, key, value: list },
              update: { value: list },
              select: { id: true },
            }),
      ];
    });
    await this.prisma.$transaction(operations);
    return this.get(userId);
  }
}
