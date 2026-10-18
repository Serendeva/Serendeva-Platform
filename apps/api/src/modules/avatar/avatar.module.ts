import { Module } from '@nestjs/common';
import { AvatarController } from './avatar.controller';
import { AvatarService } from './avatar.service';
import { AvatarResultHandler } from './avatar-result.handler';
import { AvatarTryOnResultHandler } from './try-on/avatar-try-on-result.handler';
import { TryOnService } from './try-on/try-on.service';

/** Avatar module — create/regenerate/status/delete + avatar:generate and try-on render enqueue + idempotent results. */
@Module({
  controllers: [AvatarController],
  providers: [AvatarService, AvatarResultHandler, TryOnService, AvatarTryOnResultHandler],
})
export class AvatarModule {}
