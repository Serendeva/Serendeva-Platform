import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { JobEventsListener } from './realtime/job-events.listener';
import { RealtimeAuthService } from './realtime/realtime-auth.service';
import { RealtimeEmitterService } from './realtime/realtime-emitter.service';
import { RealtimeGateway } from './realtime/realtime.gateway';

/**
 * Notification module — Socket.io realtime (`job:*` pushes). Push notifications come later.
 * `JobsModule` is imported so the listener can read a job's client-safe view; only the emitter is
 * exported, so other modules push events without touching sockets directly.
 */
@Module({
  imports: [JobsModule],
  providers: [RealtimeGateway, RealtimeAuthService, RealtimeEmitterService, JobEventsListener],
  exports: [RealtimeEmitterService],
})
export class NotificationModule {}
