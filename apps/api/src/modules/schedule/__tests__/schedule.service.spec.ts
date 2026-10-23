import { Prisma } from '@serendeva/database';
import { MAX_FUTURE_SCHEDULE_ENTRIES } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import { CalendarEventNotFoundException } from '../../calendar/exceptions/calendar.exceptions';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { OutfitNotFoundException } from '../../outfit/exceptions/outfit.exceptions';
import type { ScheduleEntryRow } from '../dto/schedule-response.dto';
import {
  ScheduleDateOutsideEventException,
  ScheduleLimitExceededException,
  ScheduleNotFoundException,
  ScheduleSlotTakenException,
} from '../exceptions/schedule.exceptions';
import { ScheduleService } from '../schedule.service';

const USER = 'u_1';
const NOW = new Date('2026-10-23T09:00:00.000Z');
const TODAY = new Date('2026-10-23T00:00:00.000Z');

const EVENT = {
  id: 'evt_1',
  startAt: new Date('2026-11-08T10:00:00Z'),
  endAt: new Date('2026-11-09T16:00:00Z'),
  timezone: 'UTC',
};

const row = (over: Partial<ScheduleEntryRow> & { outfitId?: string } = {}): ScheduleEntryRow => ({
  id: 'sch_1',
  date: new Date('2026-11-08T00:00:00Z'),
  notes: null,
  calendarEventId: null,
  outfit: {
    id: over.outfitId ?? 'o_1',
    name: 'Look',
    occasion: null,
    matchScore: null,
    previewKey: null,
  },
  ...over,
});

const prismaError = (code: string): Prisma.PrismaClientKnownRequestError =>
  new Prisma.PrismaClientKnownRequestError('boom', { code, clientVersion: 'test' });

interface Opts {
  outfit?: { id: string } | null;
  /** Answers per call of `outfit.findFirst`, for the "gone meanwhile" re-checks. */
  outfitAfter?: { id: string } | null;
  event?: typeof EVENT | null;
  eventAfter?: typeof EVENT | null;
  upcoming?: number;
  /** Each entry is what one `create` call does: a row to return, or an error to throw. */
  creates?: Array<ScheduleEntryRow | Error>;
  /** Each entry is what one slot read finds. */
  slotReads?: Array<ScheduleEntryRow | null>;
}

function make(opts: Opts = {}) {
  const creates = [...(opts.creates ?? [row()])];
  const slotReads = [...(opts.slotReads ?? [])];
  const outfitFinds = [opts.outfit === undefined ? { id: 'o_1' } : opts.outfit, opts.outfitAfter];
  const eventFinds = [opts.event === undefined ? EVENT : opts.event, opts.eventAfter];
  const prisma = {
    outfit: {
      findFirst: vi.fn(async (_a: unknown) =>
        outfitFinds.length > 1 ? outfitFinds.shift() : outfitFinds[0],
      ),
    },
    calendarEvent: {
      findFirst: vi.fn(async (_a: unknown) =>
        eventFinds.length > 1 ? eventFinds.shift() : eventFinds[0],
      ),
    },
    outfitSchedule: {
      count: vi.fn(async (_a: unknown) => opts.upcoming ?? 0),
      create: vi.fn(async (_a: unknown) => {
        const next = creates.shift();
        if (next instanceof Error) throw next;
        return next ?? row();
      }),
      findFirst: vi.fn(async (_a: unknown) => slotReads.shift() ?? null),
      findMany: vi.fn(async (_a: unknown) => [row()]),
      deleteMany: vi.fn(async (_a: unknown) => ({ count: 1 })),
    },
  };
  const service = new ScheduleService(prisma as unknown as PrismaService);
  return { prisma, service };
}

describe('ScheduleService.create', () => {
  it("404s for another user's or an unknown outfit, writing nothing", async () => {
    const { service, prisma } = make({ outfit: null });
    await expect(
      service.create(USER, { outfitId: 'o_x', date: '2026-11-08' }, NOW),
    ).rejects.toBeInstanceOf(OutfitNotFoundException);
    expect(prisma.outfit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o_x', userId: USER } }),
    );
    expect(prisma.outfitSchedule.create).not.toHaveBeenCalled();
  });

  it("404s for another user's or an unknown event, writing nothing", async () => {
    const { service, prisma } = make({ event: null });
    await expect(
      service.create(USER, { outfitId: 'o_1', date: '2026-11-08', calendarEventId: 'evt_x' }, NOW),
    ).rejects.toBeInstanceOf(CalendarEventNotFoundException);
    expect(prisma.calendarEvent.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'evt_x', userId: USER } }),
    );
    expect(prisma.outfitSchedule.create).not.toHaveBeenCalled();
  });

  it('rejects a date outside the event, writing nothing', async () => {
    const { service, prisma } = make();
    await expect(
      service.create(USER, { outfitId: 'o_1', date: '2026-11-10', calendarEventId: 'evt_1' }, NOW),
    ).rejects.toBeInstanceOf(ScheduleDateOutsideEventException);
    expect(prisma.outfitSchedule.create).not.toHaveBeenCalled();
  });

  it('plans a general entry for the day (UTC midnight, no event)', async () => {
    const { service, prisma } = make();
    const result = await service.create(
      USER,
      { outfitId: 'o_1', date: '2026-11-08', notes: 'Brunch' },
      NOW,
    );
    expect(result.created).toBe(true);
    expect(prisma.outfitSchedule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: USER,
          outfitId: 'o_1',
          date: new Date('2026-11-08T00:00:00.000Z'),
          calendarEventId: null,
          notes: 'Brunch',
        },
      }),
    );
    expect(prisma.calendarEvent.findFirst).not.toHaveBeenCalled();
  });

  it('plans an event entry on one of the event days', async () => {
    const { service, prisma } = make({ creates: [row({ calendarEventId: 'evt_1' })] });
    const result = await service.create(
      USER,
      { outfitId: 'o_1', date: '2026-11-09', calendarEventId: 'evt_1' },
      NOW,
    );
    expect(result.created).toBe(true);
    expect(prisma.outfitSchedule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ calendarEventId: 'evt_1', notes: null }),
      }),
    );
  });

  it('treats a null calendarEventId as no event', async () => {
    const { service, prisma } = make();
    await service.create(USER, { outfitId: 'o_1', date: '2026-11-08', calendarEventId: null }, NOW);
    expect(prisma.calendarEvent.findFirst).not.toHaveBeenCalled();
  });

  describe('a taken slot', () => {
    it('returns the existing entry, created=false, when it is the same outfit on the same day', async () => {
      const existing = row({ id: 'sch_old' });
      const { service, prisma } = make({
        creates: [prismaError('P2002')],
        slotReads: [existing],
      });
      const result = await service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW);
      expect(result).toEqual({ entry: existing, created: false });
      // The general slot is the user's day without an event.
      expect(prisma.outfitSchedule.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: USER,
            calendarEventId: null,
            date: new Date('2026-11-08T00:00:00.000Z'),
          },
        }),
      );
    });

    it('refuses a different outfit in the same slot with SCHEDULE_SLOT_TAKEN', async () => {
      const { service } = make({
        creates: [prismaError('P2002')],
        slotReads: [row({ outfitId: 'o_other' })],
      });
      await expect(
        service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW),
      ).rejects.toBeInstanceOf(ScheduleSlotTakenException);
    });

    it("reads an event's slot by the event alone, whatever day its entry is on", async () => {
      const existing = row({ calendarEventId: 'evt_1', date: new Date('2026-11-09T00:00:00Z') });
      const { service, prisma } = make({ creates: [prismaError('P2002')], slotReads: [existing] });
      const result = await service.create(
        USER,
        { outfitId: 'o_1', date: '2026-11-09', calendarEventId: 'evt_1' },
        NOW,
      );
      expect(result.created).toBe(false);
      expect(prisma.outfitSchedule.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: USER, calendarEventId: 'evt_1' } }),
      );
    });

    it('refuses the same outfit on another day of the same event rather than ignoring the new day', async () => {
      const existing = row({ calendarEventId: 'evt_1', date: new Date('2026-11-08T00:00:00Z') });
      const { service } = make({ creates: [prismaError('P2002')], slotReads: [existing] });
      await expect(
        service.create(
          USER,
          { outfitId: 'o_1', date: '2026-11-09', calendarEventId: 'evt_1' },
          NOW,
        ),
      ).rejects.toBeInstanceOf(ScheduleSlotTakenException);
    });

    it('tries again when the clashing entry was deleted before it could be read', async () => {
      const created = row({ id: 'sch_new' });
      const { service, prisma } = make({
        creates: [prismaError('P2002'), created],
        slotReads: [null],
      });
      const result = await service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW);
      expect(result).toEqual({ entry: created, created: true });
      expect(prisma.outfitSchedule.create).toHaveBeenCalledTimes(2);
    });

    it('gives up with SCHEDULE_SLOT_TAKEN instead of looping forever', async () => {
      const { service, prisma } = make({
        creates: [prismaError('P2002'), prismaError('P2002'), prismaError('P2002')],
        slotReads: [null, null, null],
      });
      await expect(
        service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW),
      ).rejects.toBeInstanceOf(ScheduleSlotTakenException);
      expect(prisma.outfitSchedule.create.mock.calls.length).toBeLessThanOrEqual(3);
    });
  });

  describe('a row that vanished between the check and the insert', () => {
    it('answers OUTFIT_NOT_FOUND when the outfit was deleted', async () => {
      const { service } = make({ creates: [prismaError('P2003')], outfitAfter: null });
      await expect(
        service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW),
      ).rejects.toBeInstanceOf(OutfitNotFoundException);
    });

    it('answers CALENDAR_EVENT_NOT_FOUND when the event was deleted', async () => {
      const { service } = make({
        creates: [prismaError('P2003')],
        outfitAfter: { id: 'o_1' },
        eventAfter: null,
      });
      await expect(
        service.create(
          USER,
          { outfitId: 'o_1', date: '2026-11-09', calendarEventId: 'evt_1' },
          NOW,
        ),
      ).rejects.toBeInstanceOf(CalendarEventNotFoundException);
    });
  });

  it('lets an unexpected database error through', async () => {
    const failure = new Error('connection lost');
    const { service } = make({ creates: [failure] });
    await expect(service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW)).rejects.toBe(
      failure,
    );
  });

  describe('the cap on upcoming entries', () => {
    it('counts the entries dated today (UTC) or later', async () => {
      const { service, prisma } = make();
      await service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW);
      expect(prisma.outfitSchedule.count).toHaveBeenCalledWith({
        where: { userId: USER, date: { gte: TODAY } },
      });
    });

    it('still plans one more at one below the cap', async () => {
      const { service } = make({ upcoming: MAX_FUTURE_SCHEDULE_ENTRIES - 1 });
      await expect(
        service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW),
      ).resolves.toMatchObject({ created: true });
    });

    it('refuses a new entry at the cap with SCHEDULE_LIMIT_EXCEEDED', async () => {
      const { service, prisma } = make({
        upcoming: MAX_FUTURE_SCHEDULE_ENTRIES,
        slotReads: [null],
      });
      await expect(
        service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW),
      ).rejects.toBeInstanceOf(ScheduleLimitExceededException);
      expect(prisma.outfitSchedule.create).not.toHaveBeenCalled();
    });

    it('still answers a retry of an existing plan at the cap, with that plan', async () => {
      const existing = row();
      const { service, prisma } = make({
        upcoming: MAX_FUTURE_SCHEDULE_ENTRIES,
        slotReads: [existing],
      });
      const result = await service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW);
      expect(result).toEqual({ entry: existing, created: false });
      expect(prisma.outfitSchedule.create).not.toHaveBeenCalled();
    });

    it('answers SCHEDULE_SLOT_TAKEN, not the limit, for a different outfit at the cap', async () => {
      const { service } = make({
        upcoming: MAX_FUTURE_SCHEDULE_ENTRIES,
        slotReads: [row({ outfitId: 'o_other' })],
      });
      await expect(
        service.create(USER, { outfitId: 'o_1', date: '2026-11-08' }, NOW),
      ).rejects.toBeInstanceOf(ScheduleSlotTakenException);
    });
  });
});

describe('ScheduleService.list', () => {
  it('reads only the caller, the inclusive date range, oldest day first and stable within a day', async () => {
    const { service, prisma } = make();
    const { items, meta } = await service.list(USER, {
      from: '2026-11-01',
      to: '2026-11-30',
      page: 2,
      pageSize: 10,
    });
    expect(items).toHaveLength(1);
    expect(meta).toMatchObject({ page: 2, pageSize: 10 });
    expect(prisma.outfitSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: USER,
          date: {
            gte: new Date('2026-11-01T00:00:00.000Z'),
            lte: new Date('2026-11-30T00:00:00.000Z'),
          },
        },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        skip: 10,
        take: 10,
      }),
    );
  });
});

describe('ScheduleService.remove', () => {
  it("deletes only the caller's own entry", async () => {
    const { service, prisma } = make();
    await service.remove(USER, 'sch_1');
    expect(prisma.outfitSchedule.deleteMany).toHaveBeenCalledWith({
      where: { id: 'sch_1', userId: USER },
    });
  });

  it("404s for another user's or an unknown entry", async () => {
    const { service, prisma } = make();
    prisma.outfitSchedule.deleteMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.remove(USER, 'sch_x')).rejects.toBeInstanceOf(ScheduleNotFoundException);
  });
});
