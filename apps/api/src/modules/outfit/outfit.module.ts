import { Module } from '@nestjs/common';
import { OutfitController } from './outfit.controller';
import { OutfitViewService } from './outfit-view.service';
import { OutfitService } from './outfit.service';
import { OutfitWearService } from './outfit-wear.service';
import { OutfitRecommendResultHandler } from './recommendation/outfit-recommend-result.handler';
import { RecommendationInputService } from './recommendation/recommendation-input.service';
import { RecommendationService } from './recommendation/recommendation.service';

/** Outfits: manual (create/list/get/delete) and AI-suggested (`outfit:recommend` results, daily suggestions). */
@Module({
  controllers: [OutfitController],
  providers: [
    OutfitService,
    OutfitWearService,
    OutfitViewService,
    OutfitRecommendResultHandler,
    RecommendationInputService,
    RecommendationService,
  ],
  exports: [OutfitViewService],
})
export class OutfitModule {}
