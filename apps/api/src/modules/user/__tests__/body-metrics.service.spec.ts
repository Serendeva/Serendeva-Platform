import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { BodyDetectService } from '../body-detect/body-detect.service';
import { BodyMetricsService } from '../body-metrics.service';
import { BodyMetricsNotFoundException } from '../exceptions/user.exceptions';

type Row = Record<string, unknown> & { id: string; userId: string };

function assignDefined(target: Record<string, unknown>, data: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) target[key] = value; // mirrors Prisma: undefined = leave unchanged
  }
}

function makeDeps() {
  const rows = new Map<string, Row>();
  let seq = 0;
  const prisma = {
    bodyMetrics: {
      upsert: vi.fn(
        async ({
          where: { userId },
          create,
          update,
        }: {
          where: { userId: string };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const existing = rows.get(userId);
          if (existing) {
            assignDefined(existing, update);
            existing.updatedAt = new Date('2026-03-03T00:00:00.000Z');
            return existing;
          }
          const row: Row = {
            id: `bm_${++seq}`,
            userId,
            height: null,
            weight: null,
            chest: null,
            waist: null,
            hips: null,
            shoulderWidth: null,
            armLength: null,
            inseam: null,
            neckCirc: null,
            footLength: null,
            footWidth: null,
            confidence: null,
            updatedAt: new Date('2026-03-03T00:00:00.000Z'),
          };
          assignDefined(row, create);
          rows.set(userId, row);
          return row;
        },
      ),
      findUnique: vi.fn(
        async ({ where: { userId } }: { where: { userId: string } }) => rows.get(userId) ?? null,
      ),
      deleteMany: vi.fn(async ({ where: { userId } }: { where: { userId: string } }) => {
        const had = rows.delete(userId);
        return { count: had ? 1 : 0 };
      }),
    },
  };
  const bodyDetect = { cancelActive: vi.fn(async (): Promise<void> => undefined) };
  return {
    prisma,
    bodyDetect,
    service: new BodyMetricsService(
      prisma as unknown as PrismaService,
      bodyDetect as unknown as BodyDetectService,
    ),
  };
}

describe('BodyMetricsService', () => {
  let deps: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    deps = makeDeps();
  });

  it('upsert creates a row with source manual and confidence null', async () => {
    const result = await deps.service.upsert('u1', { height: 175, waist: 80 });
    expect(result).toMatchObject({ height: 175, waist: 80, source: 'manual', confidence: null });
    expect(result.updatedAt).toBe('2026-03-03T00:00:00.000Z');
  });

  it('upsert merges: a later call with only waist leaves height unchanged', async () => {
    await deps.service.upsert('u1', { height: 175, waist: 80 });
    const result = await deps.service.upsert('u1', { waist: 82 });
    expect(result.height).toBe(175);
    expect(result.waist).toBe(82);
  });

  it('upsert with waist null clears waist', async () => {
    await deps.service.upsert('u1', { height: 175, waist: 80 });
    const result = await deps.service.upsert('u1', { waist: null });
    expect(result.waist).toBeNull();
    expect(result.height).toBe(175);
  });

  it('upsert resets source to manual and confidence to null on every write', async () => {
    await deps.service.upsert('u1', { height: 175 });
    const call = deps.prisma.bodyMetrics.upsert.mock.calls[0]?.[0] as {
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    expect(call.create).toMatchObject({ source: 'manual', confidence: null });
    expect(call.update).toMatchObject({ source: 'manual', confidence: null });
  });

  it('upsert rejects a first write that carries no measurement (all nulls) and creates nothing', async () => {
    await expect(deps.service.upsert('u1', { height: null })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(deps.prisma.bodyMetrics.upsert).not.toHaveBeenCalled();
  });

  it('upsert still lets a user clear fields once measurements exist', async () => {
    await deps.service.upsert('u1', { height: 175 });
    const result = await deps.service.upsert('u1', { height: null });
    expect(result.height).toBeNull();
  });

  it('get throws BodyMetricsNotFoundException when no row exists', async () => {
    await expect(deps.service.get('u1')).rejects.toBeInstanceOf(BodyMetricsNotFoundException);
  });

  it('remove cancels a running scan before it deletes, so a late result cannot bring the data back', async () => {
    const order: string[] = [];
    deps.bodyDetect.cancelActive.mockImplementationOnce(async () => {
      order.push('cancel');
    });
    deps.prisma.bodyMetrics.deleteMany.mockImplementationOnce(async () => {
      order.push('delete');
      return { count: 0 };
    });
    await deps.service.remove('u1');
    expect(order).toEqual(['cancel', 'delete']);
    expect(deps.bodyDetect.cancelActive).toHaveBeenCalledWith('u1');
  });

  it('remove deletes nothing when the scan cannot be cancelled (the caller retries)', async () => {
    deps.bodyDetect.cancelActive.mockRejectedValueOnce(new Error('db down'));
    await expect(deps.service.remove('u1')).rejects.toThrow('db down');
    expect(deps.prisma.bodyMetrics.deleteMany).not.toHaveBeenCalled();
  });

  it('remove is idempotent', async () => {
    await deps.service.upsert('u1', { height: 175 });
    await deps.service.remove('u1');
    await expect(deps.service.remove('u1')).resolves.toBeUndefined();
    await expect(deps.service.get('u1')).rejects.toBeInstanceOf(BodyMetricsNotFoundException);
  });

  it('scopes every query by the userId argument', async () => {
    await deps.service.upsert('u1', { height: 175 });
    await deps.service.get('u1').catch(() => undefined);
    await deps.service.remove('u1');
    const upsertArg = deps.prisma.bodyMetrics.upsert.mock.calls[0]?.[0] as {
      where: { userId: string };
    };
    expect(upsertArg.where.userId).toBe('u1');
    expect(deps.prisma.bodyMetrics.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1' } }),
    );
    expect(deps.prisma.bodyMetrics.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
  });
});
