import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, type CalendarEvent } from '@serendeva/database';
import {
  buildPaginationMeta,
  type CreateCalendarEventInput,
  type ListCalendarEventsQuery,
  type PaginationMeta,
  type PaginationQuery,
  type UpdateCalendarEventInput,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import type { EventOutfitRow } from './dto/calendar-event-response.dto';
import {
  CalendarEventNotFoundException,
  CalendarEventReadOnlyException,
} from './exceptions/calendar.exceptions';
import { startOfDayInTimeZone, startOfNextDayInTimeZone } from './utils/day-bounds';

/**
 * Fields a user may still set on a Google-synced event: the outfit context Google knows nothing
 * about. Everything else on such an event is owned by Google and rewritten on every sync.
 */
const GOOGLE_EVENT_EDITABLE_FIELDS: ReadonlySet<string> = new Set([
  'occasion',
  'dressCode',
  'isIndoor',
  'latitude',
  'longitude',
]);

function isRecordNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
}

function toDate(value: string | null | undefined): Date | null | undefined {
  return value == null ? value : new Date(value);
}

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Events overlapping the requested window, soonest first. With no `from`, the window opens
   * now ("upcoming"); with no `to`, it is open-ended. Served from our own table only -- Google
   * is never called on a read, so a Google outage cannot break the list
   * (OPERATIONS_AND_RELIABILITY.md §7).
   */
  async listEvents(
    userId: string,
    query: ListCalendarEventsQuery,
  ): Promise<{ items: CalendarEvent[]; meta: PaginationMeta }> {
    const timeZone = query.timezone ?? 'UTC';
    const windowStart = query.from ? startOfDayInTimeZone(query.from, timeZone) : new Date();
    const windowEnd = query.to ? startOfNextDayInTimeZone(query.to, timeZone) : null;

    const where: Prisma.CalendarEventWhereInput = {
      userId,
      ...(windowEnd && { startAt: { lt: windowEnd } }),
      // Starts inside the window, or started earlier and is still running at its start.
      OR: [{ startAt: { gte: windowStart } }, { endAt: { gt: windowStart } }],
    };

    const [items, total] = await Promise.all([
      this.prisma.calendarEvent.findMany({
        where,
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.calendarEvent.count({ where }),
    ]);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async getEvent(userId: string, id: string): Promise<CalendarEvent> {
    const event = await this.prisma.calendarEvent.findFirst({ where: { id, userId } });
    if (!event) throw new CalendarEventNotFoundException();
    return event;
  }

  async createEvent(userId: string, dto: CreateCalendarEventInput): Promise<CalendarEvent> {
    return this.prisma.calendarEvent.create({
      data: {
        userId,
        title: dto.title,
        description: dto.description,
        startAt: new Date(dto.startAt),
        endAt: toDate(dto.endAt),
        isAllDay: dto.isAllDay ?? false,
        location: dto.location,
        latitude: dto.latitude,
        longitude: dto.longitude,
        isIndoor: dto.isIndoor,
        occasion: dto.occasion,
        dressCode: dto.dressCode,
        timezone: dto.timezone,
      },
    });
  }

  async updateEvent(
    userId: string,
    id: string,
    dto: UpdateCalendarEventInput,
  ): Promise<CalendarEvent> {
    const existing = await this.getEvent(userId, id); // ownership check, throws CalendarEventNotFoundException

    const changedFields = Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([field]) => field);
    if (existing.googleEventId && changedFields.some((f) => !GOOGLE_EVENT_EDITABLE_FIELDS.has(f))) {
      throw new CalendarEventReadOnlyException();
    }

    // The schema can only compare startAt/endAt when a PATCH carries both; re-check the pair
    // against the stored row so a one-sided edit cannot leave an event ending before it starts.
    const startAt = toDate(dto.startAt) ?? existing.startAt;
    const endAt = dto.endAt === undefined ? existing.endAt : toDate(dto.endAt);
    if (endAt && endAt < startAt) {
      throw new BadRequestException('endAt must not be before startAt');
    }

    try {
      return await this.prisma.calendarEvent.update({
        // userId in the where keeps the write itself owner-scoped, not just the read above.
        where: { id, userId },
        data: {
          ...dto,
          ...(dto.startAt !== undefined && { startAt: new Date(dto.startAt) }),
          ...(dto.endAt !== undefined && { endAt: toDate(dto.endAt) }),
        },
      });
    } catch (err) {
      // Deleted between the ownership read and the write (e.g. a concurrent sync or delete).
      if (isRecordNotFound(err)) throw new CalendarEventNotFoundException();
      throw err;
    }
  }

  async deleteEvent(userId: string, id: string): Promise<void> {
    const existing = await this.getEvent(userId, id);
    // Deleting only our copy would be undone by the next sync -- send the user to the source.
    if (existing.googleEventId) throw new CalendarEventReadOnlyException();
    // deleteMany: a concurrent delete of the same row is a no-op, not a P2025.
    // OutfitSchedule.calendarEventId is ON DELETE SET NULL, so planned outfits survive unlinked.
    await this.prisma.calendarEvent.deleteMany({ where: { id, userId } });
  }

  /**
   * Outfits already planned for this event (`OutfitSchedule` rows linked to it). Generating
   * NEW suggestions is the outfit module's job (`POST /outfits/suggestions/event`) -- this reads
   * the shared table directly, the same no-cross-module-call pattern `avatar` uses for BodyMetrics.
   */
  async listEventOutfits(
    userId: string,
    id: string,
    query: PaginationQuery,
  ): Promise<{ items: EventOutfitRow[]; meta: PaginationMeta }> {
    await this.getEvent(userId, id); // ownership check

    const where = { userId, calendarEventId: id };
    const [items, total] = await Promise.all([
      this.prisma.outfitSchedule.findMany({
        where,
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          date: true,
          notes: true,
          outfit: {
            select: { id: true, name: true, occasion: true, matchScore: true, previewKey: true },
          },
        },
      }),
      this.prisma.outfitSchedule.count({ where }),
    ]);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }
}
