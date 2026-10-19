import { Module } from '@nestjs/common';
import { OutfitController } from './outfit.controller';
import { OutfitViewService } from './outfit-view.service';
import { OutfitService } from './outfit.service';
import { OutfitRecommendResultHandler } from './recommendation/outfit-recommend-result.handler';

/** Outfits: manual (create/list/get/delete) and AI-suggested (`outfit:recommend` results, daily suggestions). */
@Module({
  controllers: [OutfitController],
  providers: [OutfitService, OutfitViewService, OutfitRecommendResultHandler],
  exports: [OutfitViewService],
})
export class OutfitModule {}
