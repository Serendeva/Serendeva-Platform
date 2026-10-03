import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarService } from '../calendar.service';
import {
  CalendarEventNotFoundException,
  CalendarEventReadOnlyException,
} from '../exceptions/calendar.exceptions';

type Row = Record<string, unknown> & { id: string; userId: string };

function makeDeps() {
  const events = new Map<string, Row>();
  let seq = 0;
  const prisma = {
    calendarEvent: {
      findMany: vi.fn(async (_args: unknown) => [...events.values()]),
      count: vi.fn(async () => events.size),
      findFirst: vi.fn(
        async ({ where: { id, userId } }: { where: { id: string; userId: string } }) => {
          const row = events.get(id);
          return row && row.userId === userId ? row : null;
        },
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> & { userId: string } }) => {
        const row: Row = { id: `evt_${++seq}`, googleEventId: null, endAt: null, ...data };
        events.set(row.id, row);
        return row;
      }),
      update: vi.fn(
        async ({
          where: { id, userId },
          data,
        }: {
          where: { id: string; userId: string };
          data: Record<string, unknown>;
        }) => {
          const row = events.get(id);
          if (!row || row.userId !== userId) {
            throw new Prisma.PrismaClientKnownRequestError('not found', {
              code: 'P2025',
              clientVersion: 'test',
            });
          }
          Object.assign(row, data);
          return row;
        },
      ),
      deleteMany: vi.fn(
        async ({ where: { id, userId } }: { where: { id: string; userId: string } }) => {
          const row = events.get(id);
          if (row && row.userId === userId) events.delete(id);
          return { count: row ? 1 : 0 };
        },
      ),
    },
    outfitSchedule: {
      findMany: vi.fn(async (_args: unknown) => []),
      count: vi.fn(async () => 0),
    },
  };
  return { prisma, events };
}

const QUERY = { page: 1, pageSize: 20 };

describe('CalendarService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: CalendarService;

  beforeEach(() => {
    deps = makeDeps();
    service = new CalendarService(deps.prisma as never);
  });

  function seed(row: Partial<Row> = {}): Row {
    const full: Row = {
      id: 'evt_seed',
      userId: 'usr_1',
      title: 'Seeded',
      startAt: new Date('2026-11-08T10:00:00Z'),
      endAt: new Date('2026-11-08T12:00:00Z'),
      googleEventId: null,
      ...row,
    };
    deps.events.set(full.id, full);
    return full;
  }

  describe('listEvents', () => {
    it('scopes the query to the caller and orders soonest-first', async () => {
      await service.listEvents('usr_1', QUERY);

      const args = deps.prisma.calendarEvent.findMany.mock.calls[0]?.[0] as {
        where: { userId: string };
        orderBy: unknown;
        skip: number;
        take: number;
      };
      expect(args.where.userId).toBe('usr_1');
      expect(args.orderBy).toEqual([{ startAt: 'asc' }, { id: 'asc' }]);
      expect(args.skip).toBe(0);
      expect(args.take).toBe(20);
    });

    it('interprets from/to as whole days in the requested timezone', async () => {
      await service.listEvents('usr_1', {
        ...QUERY,
        from: '2026-07-07',
        to: '2026-07-31',
        timezone: 'Asia/Colombo',
      });

      const { where } = deps.prisma.calendarEvent.findMany.mock.calls[0]?.[0] as {
        where: Record<string, unknown>;
      };
      const windowStart = new Date('2026-07-06T18:30:00.000Z'); // 7 Jul 00:00 in Colombo
      expect(where.OR).toEqual([{ startAt: { gte: windowStart } }, { endAt: { gt: windowStart } }]);
      // `to` is inclusive of the whole day: exclusive bound = 1 Aug 00:00 in Colombo.
      expect(where.startAt).toEqual({ lt: new Date('2026-07-31T18:30:00.000Z') });
    });

    it('defaults to upcoming events (from now, open-ended) when no range is given', async () => {
      const before = Date.now();
      await service.listEvents('usr_1', QUERY);

      const { where } = deps.prisma.calendarEvent.findMany.mock.calls[0]?.[0] as {
        where: { startAt?: unknown; OR: [{ startAt: { gte: Date } }, unknown] };
      };
      expect(where.startAt).toBeUndefined();
      expect(where.OR[0].startAt.gte.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('applies the page offset and reports pagination meta', async () => {
      deps.prisma.calendarEvent.count.mockResolvedValue(45);
      const { meta } = await service.listEvents('usr_1', { page: 3, pageSize: 20 });

      const args = deps.prisma.calendarEvent.findMany.mock.calls[0]?.[0] as { skip: number };
      expect(args.skip).toBe(40);
      expect(meta).toEqual({ page: 3, pageSize: 20, total: 45, totalPages: 3 });
    });
  });

  describe('createEvent', () => {
    it('stores instants as Dates and defaults isAllDay to false', async () => {
      const event = await service.createEvent('usr_1', {
        title: 'Wedding',
        startAt: '2026-11-08T10:00:00+05:30',
        endAt: '2026-11-08T14:00:00+05:30',
        occasion: 'WEDDING',
        timezone: 'Asia/Colombo',
      });

      expect(event).toMatchObject({
        userId: 'usr_1',
        title: 'Wedding',
        startAt: new Date('2026-11-08T04:30:00Z'),
        endAt: new Date('2026-11-08T08:30:00Z'),
        isAllDay: false,
        occasion: 'WEDDING',
      });
    });
  });

  describe('getEvent', () => {
    it("404s on another user's event rather than revealing it exists", async () => {
      seed({ userId: 'usr_other' });
      await expect(service.getEvent('usr_1', 'evt_seed')).rejects.toBeInstanceOf(
        CalendarEventNotFoundException,
      );
    });
  });

  describe('updateEvent', () => {
    it('updates only the supplied fields', async () => {
      seed();
      const updated = await service.updateEvent('usr_1', 'evt_seed', { dressCode: 'Formal' });

      expect(updated).toMatchObject({ title: 'Seeded', dressCode: 'Formal' });
      const { data } = deps.prisma.calendarEvent.update.mock.calls[0]?.[0] as {
        data: Record<string, unknown>;
      };
      expect(data).toEqual({ dressCode: 'Formal' });
    });

    it('keeps the write scoped to the owner', async () => {
      seed();
      await service.updateEvent('usr_1', 'evt_seed', { title: 'Renamed' });
      expect(deps.prisma.calendarEvent.update.mock.calls[0]?.[0]).toMatchObject({
        where: { id: 'evt_seed', userId: 'usr_1' },
      });
    });

    it('clears endAt when patched to null', async () => {
      seed();
      const updated = await service.updateEvent('usr_1', 'evt_seed', { endAt: null });
      expect(updated.endAt).toBeNull();
    });

    it('rejects a new start that falls after the stored end', async () => {
      seed();
      await expect(
        service.updateEvent('usr_1', 'evt_seed', { startAt: '2026-11-08T13:00:00Z' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(deps.prisma.calendarEvent.update).not.toHaveBeenCalled();
    });

    it('rejects a new end that falls before the stored start', async () => {
      seed();
      await expect(
        service.updateEvent('usr_1', 'evt_seed', { endAt: '2026-11-08T09:00:00Z' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows moving start past the stored end when the end is cleared in the same patch', async () => {
      seed();
      const updated = await service.updateEvent('usr_1', 'evt_seed', {
        startAt: '2026-11-08T13:00:00Z',
        endAt: null,
      });
      expect(updated.startAt).toEqual(new Date('2026-11-08T13:00:00Z'));
    });

    it("404s when updating another user's event", async () => {
      seed({ userId: 'usr_other' });
      await expect(
        service.updateEvent('usr_1', 'evt_seed', { title: 'Hijack' }),
      ).rejects.toBeInstanceOf(CalendarEventNotFoundException);
    });

    it('404s cleanly when the row is deleted between the read and the write', async () => {
      seed();
      deps.prisma.calendarEvent.update.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('gone', { code: 'P2025', clientVersion: 'test' }),
      );
      await expect(
        service.updateEvent('usr_1', 'evt_seed', { title: 'Late' }),
      ).rejects.toBeInstanceOf(CalendarEventNotFoundException);
    });

    describe('Google-synced events', () => {
      it('lets the user add outfit context', async () => {
        seed({ googleEventId: 'g_1' });
        const updated = await service.updateEvent('usr_1', 'evt_seed', {
          occasion: 'FORMAL_EVENT',
          dressCode: 'Black tie',
          isIndoor: true,
          latitude: 6.9271,
          longitude: 79.8612,
        });
        expect(updated).toMatchObject({ occasion: 'FORMAL_EVENT', dressCode: 'Black tie' });
      });

      it.each([
        ['title', { title: 'Renamed' }],
        ['startAt', { startAt: '2026-11-09T10:00:00Z' }],
        ['location', { location: 'Elsewhere' }],
        ['a mix of allowed and Google-owned fields', { dressCode: 'Formal', title: 'Renamed' }],
      ])('refuses to change %s', async (_label, patch) => {
        seed({ googleEventId: 'g_1' });
        await expect(service.updateEvent('usr_1', 'evt_seed', patch)).rejects.toBeInstanceOf(
          CalendarEventReadOnlyException,
        );
        expect(deps.prisma.calendarEvent.update).not.toHaveBeenCalled();
      });
    });
  });

  describe('deleteEvent', () => {
    it('deletes an app-created event', async () => {
      seed();
      await service.deleteEvent('usr_1', 'evt_seed');
      expect(deps.events.has('evt_seed')).toBe(false);
    });

    it('refuses to delete a Google-synced event (the next sync would bring it back)', async () => {
      seed({ googleEventId: 'g_1' });
      await expect(service.deleteEvent('usr_1', 'evt_seed')).rejects.toBeInstanceOf(
        CalendarEventReadOnlyException,
      );
      expect(deps.events.has('evt_seed')).toBe(true);
    });

    it("404s on another user's event and leaves it in place", async () => {
      seed({ userId: 'usr_other' });
      await expect(service.deleteEvent('usr_1', 'evt_seed')).rejects.toBeInstanceOf(
        CalendarEventNotFoundException,
      );
      expect(deps.events.has('evt_seed')).toBe(true);
    });
  });

  describe('listEventOutfits', () => {
    it('checks ownership of the event before reading its outfits', async () => {
      seed({ userId: 'usr_other' });
      await expect(service.listEventOutfits('usr_1', 'evt_seed', QUERY)).rejects.toBeInstanceOf(
        CalendarEventNotFoundException,
      );
      expect(deps.prisma.outfitSchedule.findMany).not.toHaveBeenCalled();
    });

    it("reads only the caller's schedules for that event, without the R2 key leaving select", async () => {
      seed();
      await service.listEventOutfits('usr_1', 'evt_seed', QUERY);

      const args = deps.prisma.outfitSchedule.findMany.mock.calls[0]?.[0] as {
        where: unknown;
        take: number;
      };
      expect(args.where).toEqual({ userId: 'usr_1', calendarEventId: 'evt_seed' });
      expect(args.take).toBe(20);
    });
  });
});
