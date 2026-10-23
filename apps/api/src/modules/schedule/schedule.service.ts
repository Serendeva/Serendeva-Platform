import { Injectable } from '@nestjs/common';
import {
  MAX_FUTURE_SCHEDULE_ENTRIES,
  buildPaginationMeta,
  type CreateScheduleEntryInput,
  type ListScheduleQuery,
  type PaginationMeta,
} from '@serendeva/types';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CalendarEventNotFoundException } from '../calendar/exceptions/calendar.exceptions';
import { OutfitNotFoundException } from '../outfit/exceptions/outfit.exceptions';
import { utcDayStart } from '../outfit/recommendation/recommendation.constants';
import { SCHEDULE_ENTRY_SELECT, type ScheduleEntryRow } from './dto/schedule-response.dto';
import {
  ScheduleDateOutsideEventException,
  ScheduleLimitExceededException,
  ScheduleNotFoundException,
  ScheduleSlotTakenException,
} from './exceptions/schedule.exceptions';
import { isDateWithinEvent } from './utils/event-days';

/** Insert attempts when the entry that blocked us keeps vanishing before it can be read. */
const MAX_INSERT_ATTEMPTS = 3;

export interface CreateScheduleResult {
  readonly entry: ScheduleEntryRow;
  /** False when the very same plan already existed and that entry is being returned. */
  readonly created: boolean;
}

/** `YYYY-MM-DD` as the UTC midnight Prisma stores in a `@db.Date` column. */
function toDbDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/**
 * The outfit schedule: which outfit the caller plans to wear on a day, or for one of their events.
 *
 * An entry sits in a slot -- the day's general slot (no event) or its event's slot -- and a slot holds
 * one outfit. Two partial unique indexes enforce that (`outfit_schedules_general_slot_key`,
 * `outfit_schedules_event_slot_key`), so concurrent requests cannot both win: we insert, and only on a
 * unique violation read the blocking entry back.
 */
@Injectable()
export class ScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    input: CreateScheduleEntryInput,
    now: Date = new Date(),
  ): Promise<CreateScheduleResult> {
    const outfit = await this.prisma.outfit.findFirst({
      where: { id: input.outfitId, userId },
      select: { id: true },
    });
    if (!outfit) throw new OutfitNotFoundException();

    const calendarEventId = input.calendarEventId ?? null;
    if (calendarEventId !== null) {
      const event = await this.prisma.calendarEvent.findFirst({
        where: { id: calendarEventId, userId },
        select: { id: true, startAt: true, endAt: true, timezone: true },
      });
      if (!event) throw new CalendarEventNotFoundException();
      if (!isDateWithinEvent(input.date, event)) throw new ScheduleDateOutsideEventException();
    }

    const date = toDbDate(input.date);
    const slot = { userId, calendarEventId, ...(calendarEventId === null && { date }) };

    // A soft cap (two racing requests can overshoot by one). Checked before the insert, but a retry of a
    // plan that already exists must keep answering with that plan, so look at the slot first when full.
    const upcoming = await this.prisma.outfitSchedule.count({
      where: { userId, date: { gte: utcDayStart(now) } },
    });
    if (upcoming >= MAX_FUTURE_SCHEDULE_ENTRIES) {
      const existing = await this.readSlot(slot);
      if (existing) return this.settle(existing, input.outfitId, date);
      throw new ScheduleLimitExceededException();
    }

    for (let attempt = 1; attempt <= MAX_INSERT_ATTEMPTS; attempt += 1) {
      try {
        const entry = await this.prisma.outfitSchedule.create({
          data: {
            userId,
            outfitId: input.outfitId,
            date,
            calendarEventId,
            notes: input.notes ?? null,
          },
          select: SCHEDULE_ENTRY_SELECT,
        });
        return { entry, created: true };
      } catch (err) {
        if (isForeignKeyViolation(err)) {
          // The outfit or the event was deleted between the checks above and the insert.
          await this.throwWhicheverIsGone(userId, input.outfitId, calendarEventId);
          throw err;
        }
        if (!isUniqueViolation(err)) throw err;
        const existing = await this.readSlot(slot);
        if (existing) return this.settle(existing, input.outfitId, date);
        // The blocking entry was deleted before we could read it: the slot is free again, so try again.
      }
    }
    throw new ScheduleSlotTakenException();
  }

  /** Entries dated within [from, to] (both ends included), oldest day first. */
  async list(
    userId: string,
    query: ListScheduleQuery,
  ): Promise<{ items: ScheduleEntryRow[]; meta: PaginationMeta }> {
    const where = { userId, date: { gte: toDbDate(query.from), lte: toDbDate(query.to) } };
    const [items, total] = await Promise.all([
      this.prisma.outfitSchedule.findMany({
        where,
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: SCHEDULE_ENTRY_SELECT,
      }),
      this.prisma.outfitSchedule.count({ where }),
    ]);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async remove(userId: string, id: string): Promise<void> {
    // userId in the where keeps the write itself owner-scoped; deleteMany makes a concurrent delete a no-op.
    const { count } = await this.prisma.outfitSchedule.deleteMany({ where: { id, userId } });
    if (count === 0) throw new ScheduleNotFoundException();
  }

  private readSlot(slot: {
    userId: string;
    calendarEventId: string | null;
    date?: Date;
  }): Promise<ScheduleEntryRow | null> {
    return this.prisma.outfitSchedule.findFirst({ where: slot, select: SCHEDULE_ENTRY_SELECT });
  }

  /**
   * The slot is taken. The same outfit on the same day is the same plan again (a retry, a double tap):
   * answer with it. Anything else is a conflict -- including the same outfit on another day of the
   * same event, so a new day is never silently dropped.
   */
  private settle(existing: ScheduleEntryRow, outfitId: string, date: Date): CreateScheduleResult {
    if (existing.outfit.id === outfitId && existing.date.getTime() === date.getTime()) {
      return { entry: existing, created: false };
    }
    throw new ScheduleSlotTakenException();
  }

  private async throwWhicheverIsGone(
    userId: string,
    outfitId: string,
    calendarEventId: string | null,
  ): Promise<void> {
    const outfit = await this.prisma.outfit.findFirst({
      where: { id: outfitId, userId },
      select: { id: true },
    });
    if (!outfit) throw new OutfitNotFoundException();
    if (calendarEventId === null) return;
    const event = await this.prisma.calendarEvent.findFirst({
      where: { id: calendarEventId, userId },
      select: { id: true },
    });
    if (!event) throw new CalendarEventNotFoundException();
  }
}
