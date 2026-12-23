import { Injectable } from '@nestjs/common';
import { DATA_EXPORT_VERSION, dataExportFileSchema, type DataExportFile } from '@serendeva/types';
import { ZodError } from 'zod';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { DATA_EXPORT_MAX_ROWS_PER_SECTION, DATA_EXPORT_PAGE_SIZE } from './data-export.constants';

interface PageArgs {
  readonly take: number;
  readonly cursor?: { readonly id: string };
  readonly skip?: number;
}

/** `{ a: true, b: true }` from the names: each query lists, on one line, exactly the fields it wants. */
const pick = <K extends string>(...keys: K[]): Record<K, true> =>
  Object.fromEntries(keys.map((key) => [key, true])) as Record<K, true>;

const iso = (date: Date): string => date.toISOString();
const isoOrNull = (date: Date | null): string | null => (date === null ? null : iso(date));

/**
 * Builds the export file for ONE user (DATA_LIFECYCLE.md §4). Three layers keep it to the user's own
 * data: every query is keyed by `userId` and names the fields it wants (`select`, never a whole row, so a
 * column added to a model later is not exported by accident); the mapping below copies named fields;
 * and the result is parsed through the strict `dataExportFileSchema`, so a field that slipped through
 * (a hash, a token, an address) fails the export instead of reaching the file.
 *
 * Reads are paged by id (`DATA_EXPORT_PAGE_SIZE` rows a query), never one unbounded `findMany`, and a
 * section stops at `DATA_EXPORT_MAX_ROWS_PER_SECTION` rows (named in `truncated`).
 */
@Injectable()
export class DataExportAssembler {
  constructor(private readonly prisma: PrismaService) {}

  async assemble(userId: string, now: Date): Promise<{ json: string; sizeBytes: number }> {
    const truncated: string[] = [];
    const rows = <T extends { id: string }>(
      section: string,
      fetch: (page: PageArgs) => Promise<T[]>,
    ): Promise<T[]> => this.collect(section, fetch, truncated);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        skinTone: true,
        isVerified: true,
        createdAt: true,
        lastLoginAt: true,
        bodyDataConsentAt: true,
        oauthAccounts: {
          select: pick('provider', 'createdAt'),
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!user) throw new Error('Account not found');
    const { bodyDataConsentAt, oauthAccounts, ...profile } = user;

    const [bodyMetrics, avatar, connection] = await Promise.all([
      this.prisma.bodyMetrics.findUnique({
        where: { userId },
        select: pick(
          'height',
          'weight',
          'chest',
          'waist',
          'hips',
          'shoulderWidth',
          'armLength',
          'inseam',
          'neckCirc',
          'footLength',
          'footWidth',
          'source',
          'confidence',
          'updatedAt',
        ),
      }),
      this.prisma.avatar.findUnique({
        where: { userId },
        select: pick('status', 'meshKey', 'thumbnailKey', 'polyCount', 'processedAt', 'createdAt'),
      }),
      // Status only: the encrypted Google tokens are not even selected.
      this.prisma.calendarConnection.findUnique({
        where: { userId },
        select: pick('provider', 'createdAt', 'lastSyncedAt'),
      }),
    ]);

    const preferences = await rows('preferences', (page) =>
      this.prisma.userPreference.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        select: pick('id', 'key', 'value', 'updatedAt'),
        ...page,
      }),
    );
    const garments = await rows('garments', (page) =>
      this.prisma.garment.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          status: true,
          name: true,
          category: true,
          style: true,
          season: true,
          primaryColor: true,
          secondaryColor: true,
          colorPalette: true,
          brand: true,
          fabric: true,
          tags: true,
          originalImageKey: true,
          processedImageKey: true,
          thumbnailKey: true,
          wearCount: true,
          lastWornAt: true,
          isFavorite: true,
          createdAt: true,
          metadata: {
            select: pick('lengthCm', 'widthCm', 'sleeveLenCm', 'sizeLabel'),
          },
          asset3D: { select: pick('meshKey', 'textureKey', 'thumbnailKey') },
        },
        ...page,
      }),
    );
    const outfits = await rows('outfits', (page) =>
      this.prisma.outfit.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          name: true,
          source: true,
          occasion: true,
          matchScore: true,
          isGenerated: true,
          isSaved: true,
          reasoning: true,
          previewKey: true,
          createdAt: true,
          items: {
            select: pick('garmentId', 'catalogItemId', 'category'),
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          },
        },
        ...page,
      }),
    );
    const outfitHistory = await rows('outfitHistory', (page) =>
      this.prisma.outfitHistory.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        select: pick('id', 'outfitId', 'wornAt', 'rating', 'notes'),
        ...page,
      }),
    );
    const outfitSchedules = await rows('outfitSchedules', (page) =>
      this.prisma.outfitSchedule.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        select: pick('id', 'outfitId', 'date', 'calendarEventId', 'notes', 'createdAt'),
        ...page,
      }),
    );
    const calendarEvents = await rows('calendarEvents', (page) =>
      this.prisma.calendarEvent.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        select: pick(
          'id',
          'title',
          'description',
          'startAt',
          'endAt',
          'isAllDay',
          'location',
          'latitude',
          'longitude',
          'isIndoor',
          'occasion',
          'dressCode',
          'timezone',
          'createdAt',
        ),
        ...page,
      }),
    );
    const authEvents = await rows('authEvents', (page) =>
      this.prisma.authEvent.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        // No ip, no userAgent: when it happened and which kind, nothing about where from.
        select: pick('id', 'type', 'requestedAt', 'consumedAt'),
        ...page,
      }),
    );
    const suspensionEvents = await rows('suspensionEvents', (page) =>
      this.prisma.suspensionEvent.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        // No actor: the operator's name is staff data (#315).
        select: pick('id', 'action', 'reason', 'createdAt'),
        ...page,
      }),
    );
    const processingJobs = await rows('processingJobs', (page) =>
      this.prisma.processingJob.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
        // No payload, no result: they can reference sensitive context (DATA_LIFECYCLE.md §3).
        select: pick('id', 'type', 'status', 'queuedAt', 'completedAt', 'errorCode'),
        ...page,
      }),
    );

    const draft = {
      exportVersion: DATA_EXPORT_VERSION,
      generatedAt: iso(now),
      truncated,
      user: {
        ...profile,
        createdAt: iso(profile.createdAt),
        lastLoginAt: isoOrNull(profile.lastLoginAt),
        linkedAccounts: oauthAccounts.map((account) => ({
          provider: account.provider,
          linkedAt: iso(account.createdAt),
        })),
      },
      consents: {
        bodyData: { granted: bodyDataConsentAt !== null, grantedAt: isoOrNull(bodyDataConsentAt) },
      },
      bodyMetrics: bodyMetrics && { ...bodyMetrics, updatedAt: iso(bodyMetrics.updatedAt) },
      preferences: preferences.map(({ id: _id, updatedAt, ...rest }) => ({
        ...rest,
        updatedAt: iso(updatedAt),
      })),
      avatar: avatar && {
        ...avatar,
        processedAt: isoOrNull(avatar.processedAt),
        createdAt: iso(avatar.createdAt),
      },
      garments: garments.map(({ metadata, asset3D, ...garment }) => ({
        ...garment,
        lastWornAt: isoOrNull(garment.lastWornAt),
        createdAt: iso(garment.createdAt),
        measurements: metadata,
        model3d: asset3D,
      })),
      outfits: outfits.map((outfit) => ({ ...outfit, createdAt: iso(outfit.createdAt) })),
      outfitHistory: outfitHistory.map((entry) => ({ ...entry, wornAt: iso(entry.wornAt) })),
      outfitSchedules: outfitSchedules.map((entry) => ({
        ...entry,
        date: iso(entry.date).slice(0, 10),
        createdAt: iso(entry.createdAt),
      })),
      calendarEvents: calendarEvents.map((event) => ({
        ...event,
        startAt: iso(event.startAt),
        endAt: isoOrNull(event.endAt),
        createdAt: iso(event.createdAt),
      })),
      calendarConnection: connection && {
        provider: connection.provider,
        connectedAt: iso(connection.createdAt),
        lastSyncedAt: isoOrNull(connection.lastSyncedAt),
      },
      authEvents: authEvents.map(({ id: _id, requestedAt, consumedAt, ...rest }) => ({
        ...rest,
        requestedAt: iso(requestedAt),
        consumedAt: isoOrNull(consumedAt),
      })),
      suspensionEvents: suspensionEvents.map(({ id: _id, createdAt, ...rest }) => ({
        ...rest,
        createdAt: iso(createdAt),
      })),
      processingJobs: processingJobs.map((job) => ({
        ...job,
        queuedAt: iso(job.queuedAt),
        completedAt: isoOrNull(job.completedAt),
      })),
    };

    const json = JSON.stringify(this.validate(draft), null, 2);
    return { json, sizeBytes: Buffer.byteLength(json, 'utf8') };
  }

  /** Pages through a section with an id cursor until a short page, or until the section cap. */
  private async collect<T extends { id: string }>(
    section: string,
    fetch: (page: PageArgs) => Promise<T[]>,
    truncated: string[],
  ): Promise<T[]> {
    const all: T[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await fetch({
        take: DATA_EXPORT_PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor: { id: cursor }, skip: 1 }),
      });
      all.push(...page);
      const last = page[page.length - 1];
      if (page.length < DATA_EXPORT_PAGE_SIZE || last === undefined) return all;
      if (all.length >= DATA_EXPORT_MAX_ROWS_PER_SECTION) {
        truncated.push(section);
        return all.slice(0, DATA_EXPORT_MAX_ROWS_PER_SECTION);
      }
      cursor = last.id;
    }
  }

  /** Strict parse. A failure names the offending paths only: the values are the user's data, and this ends up in logs. */
  private validate(draft: unknown): DataExportFile {
    try {
      return dataExportFileSchema.parse(draft);
    } catch (err) {
      if (!(err instanceof ZodError)) throw err;
      const where = err.issues.map((issue) => `${issue.path.join('.')} (${issue.code})`).join(', ');
      throw new Error(`Export file failed validation at ${where}`);
    }
  }
}
