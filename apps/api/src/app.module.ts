import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { LoggerModule } from 'nestjs-pino';
import { ZodValidationPipe } from 'nestjs-zod';

import { ConfigModule } from './config/config.module';
import { getHttpLogRedactPaths } from './config/http-logger.config';
import { PrismaModule } from './infrastructure/database/prisma.module';
import { CacheModule } from './infrastructure/cache/cache.module';
import {
  createThrottleRedis,
  RedisThrottlerStorage,
} from './infrastructure/cache/redis-throttler.storage';
import { ObservabilityModule } from './infrastructure/observability/observability.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UserModule } from './modules/user/user.module';
import { WardrobeModule } from './modules/wardrobe/wardrobe.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { AvatarModule } from './modules/avatar/avatar.module';
import { OutfitModule } from './modules/outfit/outfit.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { ScheduleModule } from './modules/schedule/schedule.module';
import { VendorModule } from './modules/vendor/vendor.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { SizeModule } from './modules/size/size.module';
import { NotificationModule } from './modules/notification/notification.module';
import { AdminModule } from './modules/admin/admin.module';
import { DataExportModule } from './modules/data-export/data-export.module';
import { PlatformModule } from './modules/platform/platform.module';

@Module({
  imports: [
    ConfigModule,
    EventEmitterModule.forRoot(),
    LoggerModule.forRoot({
      pinoHttp: {
        transport: process.env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
        // Never log secrets or consumer-private data (SECURITY.md).
        redact: getHttpLogRedactPaths(),
      },
    }),
    // Default rate limit: 100 req / 60s (per-route overrides in modules). Counters live in Redis so all
    // API instances share them (THROTTLE_STORAGE=memory keeps them per process, for tests).
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [{ ttl: 60_000, limit: 100 }],
        storage:
          config.get<string>('throttle.storage') === 'memory'
            ? undefined
            : new RedisThrottlerStorage(
                createThrottleRedis(config.get<string>('redis.url') ?? 'redis://localhost:6379'),
              ),
      }),
    }),

    // Infrastructure (all @Global)
    PrismaModule,
    CacheModule,
    QueueModule,
    StorageModule,
    IdempotencyModule,
    ObservabilityModule,

    // Feature modules
    HealthModule,
    AuthModule,
    UserModule,
    DataExportModule,
    WardrobeModule,
    JobsModule,
    AvatarModule,
    OutfitModule,
    CalendarModule,
    ScheduleModule,
    VendorModule,
    AnalyticsModule,
    SizeModule,
    NotificationModule,
    AdminModule,
    PlatformModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Registered in the module graph (not just main.ts) so it also applies to
    // Test.createTestingModule()-built apps in e2e tests, not only the real bootstrap.
    { provide: APP_PIPE, useClass: ZodValidationPipe },
  ],
})
export class AppModule {}
