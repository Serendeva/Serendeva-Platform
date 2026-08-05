import { Module } from '@nestjs/common';
import { AvatarController } from './avatar.controller';
import { AvatarService } from './avatar.service';
import { AvatarResultHandler } from './avatar-result.handler';

/** Avatar module — create/regenerate/status/delete + avatar:generate enqueue + idempotent results. Phase 1. */
@Module({
  controllers: [AvatarController],
  providers: [AvatarService, AvatarResultHandler],
})
export class AvatarModule {}
