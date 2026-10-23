import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsModule } from '../jobs/jobs.module';
import { ExpoPushTransport } from './push/expo-push.transport';
import { LoggerPushTransport } from './push/logger-push.transport';
import { PushCleanupListener } from './push/push-cleanup.listener';
import { PushNotifierService } from './push/push-notifier.service';
import { PushTokenController } from './push/push-token.controller';
import { PushTokenService } from './push/push-token.service';
import { PUSH_TRANSPORT } from './push/push.transport';
import { PushService } from './push/push.service';
import { JobEventsListener } from './realtime/job-events.listener';
import { RealtimeAuthService } from './realtime/realtime-auth.service';
import { RealtimeEmitterService } from './realtime/realtime-emitter.service';
import { RealtimeGateway } from './realtime/realtime.gateway';

/**
 * Notification module -- Socket.io realtime (`job:*` pushes) and push notifications (the registry of
 * phones, and the sender that follows the same `job.ended` event). `JobsModule` is imported so the
 * listener can read a job's client-safe view; only the emitter is exported, so other modules push
 * events without touching sockets directly.
 */
@Module({
  imports: [JobsModule],
  controllers: [PushTokenController],
  providers: [
    RealtimeGateway,
    RealtimeAuthService,
    RealtimeEmitterService,
    JobEventsListener,
    PushTokenService,
    PushService,
    PushNotifierService,
    PushCleanupListener,
    {
      provide: PUSH_TRANSPORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        config.get<boolean>('push.enabled')
          ? new ExpoPushTransport(config.get<string>('push.expoAccessToken') ?? '')
          : new LoggerPushTransport(),
    },
  ],
  exports: [RealtimeEmitterService],
})
export class NotificationModule {}
