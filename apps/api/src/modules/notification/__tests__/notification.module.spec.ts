import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JobsModule } from '../../jobs/jobs.module';
import { JobsService } from '../../jobs/jobs.service';
import { NotificationModule } from '../notification.module';
import { ExpoPushTransport } from '../push/expo-push.transport';
import { LoggerPushTransport } from '../push/logger-push.transport';
import { PushCleanupListener } from '../push/push-cleanup.listener';
import { PushTokenController } from '../push/push-token.controller';
import { PUSH_TRANSPORT } from '../push/push.transport';
import { PushService } from '../push/push.service';
import { JobEventsListener } from '../realtime/job-events.listener';
import { RealtimeEmitterService } from '../realtime/realtime-emitter.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

/** What `PUSH_ENABLED` is in the test being run. */
let pushEnabled = false;

/** Stands in for the global ConfigModule and PrismaModule: the auth service needs the access secret and a database handle. */
@Global()
@Module({
  providers: [
    {
      provide: ConfigService,
      useValue: {
        getOrThrow: (): string => 'test-access-secret',
        get: (key: string): unknown =>
          ({ 'push.enabled': pushEnabled, 'push.expoAccessToken': 'expo-access' })[key],
      },
    },
    { provide: PrismaService, useValue: {} },
  ],
  exports: [ConfigService, PrismaService],
})
class FakeConfigModule {}

/** Stands in for JobsModule's real dependencies (Prisma, Redis): exposes only what it exports. */
@Module({
  providers: [{ provide: JobsService, useValue: { get: (): void => undefined } }],
  exports: [JobsService],
})
class FakeJobsModule {}

describe('NotificationModule wiring', () => {
  // Unit specs mock constructor arguments, so a provider Nest cannot resolve only fails at boot.
  // These specs build the real module graph so that failure shows up in CI instead.
  it('resolves the gateway, emitter and job listener', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [FakeConfigModule, EventEmitterModule.forRoot(), NotificationModule],
    })
      .overrideModule(JobsModule)
      .useModule(FakeJobsModule)
      .compile();

    expect(moduleRef.get(RealtimeGateway)).toBeInstanceOf(RealtimeGateway);
    expect(moduleRef.get(RealtimeEmitterService)).toBeInstanceOf(RealtimeEmitterService);
    expect(moduleRef.get(JobEventsListener)).toBeInstanceOf(JobEventsListener);
    expect(moduleRef.get(PushService)).toBeInstanceOf(PushService);
    expect(moduleRef.get(PushCleanupListener)).toBeInstanceOf(PushCleanupListener);
    expect(moduleRef.get(PushTokenController)).toBeInstanceOf(PushTokenController);
  });

  async function compile() {
    return Test.createTestingModule({
      imports: [FakeConfigModule, EventEmitterModule.forRoot(), NotificationModule],
    })
      .overrideModule(JobsModule)
      .useModule(FakeJobsModule)
      .compile();
  }

  it('sends nothing to Expo unless PUSH_ENABLED is true', async () => {
    pushEnabled = false;
    expect((await compile()).get(PUSH_TRANSPORT)).toBeInstanceOf(LoggerPushTransport);
  });

  it('sends through Expo when PUSH_ENABLED is true', async () => {
    pushEnabled = true;
    try {
      expect((await compile()).get(PUSH_TRANSPORT)).toBeInstanceOf(ExpoPushTransport);
    } finally {
      pushEnabled = false;
    }
  });

  it('exports the emitter so other modules can push events', () => {
    const exported = (Reflect.getMetadata('exports', NotificationModule) ?? []) as unknown[];
    expect(exported).toContain(RealtimeEmitterService);
  });

  it('JobsModule exports JobsService for the listener to inject', () => {
    const exported = Reflect.getMetadata('exports', JobsModule) as unknown[];
    expect(exported).toContain(JobsService);
  });
});
