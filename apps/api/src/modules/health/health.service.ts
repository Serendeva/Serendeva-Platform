import { Injectable } from '@nestjs/common';
import { CacheService } from '../../infrastructure/cache/cache.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';

export interface ReadinessReport {
  readonly status: 'ok' | 'degraded';
  readonly checks: { readonly database: boolean; readonly redis: boolean };
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async readiness(): Promise<ReadinessReport> {
    const [database, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()]);
    return { status: database && redis ? 'ok' : 'degraded', checks: { database, redis } };
  }

  private async checkDatabase(): Promise<boolean> {
    try {
      // Sanctioned health probe (OPERATIONS_AND_RELIABILITY.md §2) — not domain SQL.
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  private async checkRedis(): Promise<boolean> {
    try {
      return await this.cache.ping();
    } catch {
      return false;
    }
  }
}
