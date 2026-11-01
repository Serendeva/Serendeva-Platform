import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  BodyMetricsResponse,
  BodyMetricsSource,
  UpsertBodyMetricsInput,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { BodyDetectService } from './body-detect/body-detect.service';
import { BodyMetricsNotFoundException } from './exceptions/user.exceptions';

const BODY_METRICS_SELECT = {
  id: true,
  height: true,
  weight: true,
  chest: true,
  waist: true,
  hips: true,
  shoulderWidth: true,
  armLength: true,
  inseam: true,
  neckCirc: true,
  footLength: true,
  footWidth: true,
  source: true,
  confidence: true,
  updatedAt: true,
} as const;

type BodyMetricsRow = {
  id: string;
  height: number | null;
  weight: number | null;
  chest: number | null;
  waist: number | null;
  hips: number | null;
  shoulderWidth: number | null;
  armLength: number | null;
  inseam: number | null;
  neckCirc: number | null;
  footLength: number | null;
  footWidth: number | null;
  source: string;
  confidence: number | null;
  updatedAt: Date;
};

function toResponse(row: BodyMetricsRow): BodyMetricsResponse {
  return {
    id: row.id,
    height: row.height,
    weight: row.weight,
    chest: row.chest,
    waist: row.waist,
    hips: row.hips,
    shoulderWidth: row.shoulderWidth,
    armLength: row.armLength,
    inseam: row.inseam,
    neckCirc: row.neckCirc,
    footLength: row.footLength,
    footWidth: row.footWidth,
    source: row.source as BodyMetricsSource,
    confidence: row.confidence,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Consumer-private measurements: every query is keyed by the caller's own userId. */
@Injectable()
export class BodyMetricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bodyDetect: BodyDetectService,
  ) {}

  /**
   * Omitted fields stay unchanged; explicit null clears a field. Manual writes reset provenance.
   * A first write must carry at least one real measurement -- a row of nothing but nulls is
   * meaningless and usually a client bug (JSON turns NaN into null).
   */
  async upsert(userId: string, input: UpsertBodyMetricsInput): Promise<BodyMetricsResponse> {
    const fields = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    );
    await this.assertFirstWriteHasMeasurement(userId, fields);

    const data = { ...fields, source: 'manual', confidence: null };
    const row = await this.prisma.bodyMetrics.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
      select: BODY_METRICS_SELECT,
    });
    return toResponse(row);
  }

  async get(userId: string): Promise<BodyMetricsResponse> {
    const row = await this.prisma.bodyMetrics.findUnique({
      where: { userId },
      select: BODY_METRICS_SELECT,
    });
    if (!row) throw new BodyMetricsNotFoundException();
    return toResponse(row);
  }

  /**
   * Any scan still running is cancelled FIRST: its late result would otherwise write the numbers
   * straight back after the user asked for them to be gone.
   */
  async remove(userId: string): Promise<void> {
    await this.bodyDetect.cancelActive(userId);
    await this.prisma.bodyMetrics.deleteMany({ where: { userId } });
  }

  private async assertFirstWriteHasMeasurement(
    userId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    if (Object.values(fields).some((value) => value !== null)) return;
    const existing = await this.prisma.bodyMetrics.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!existing) {
      throw new BadRequestException(
        'At least one non-null measurement is required when no body metrics are on file.',
      );
    }
  }
}
