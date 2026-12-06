import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { WEATHER_FETCH, WeatherClient, type FetchFn } from './integrations/weather.client';
import { weatherConfig } from './integrations/weather.config';
import { OutfitController } from './outfit.controller';
import { OutfitViewService } from './outfit-view.service';
import { OutfitService } from './outfit.service';
import { OutfitWearService } from './outfit-wear.service';
import { OutfitRecommendResultHandler } from './recommendation/outfit-recommend-result.handler';
import { RecommendationInputService } from './recommendation/recommendation-input.service';
import { RecommendationService } from './recommendation/recommendation.service';

const globalFetch: FetchFn = (input, init) => fetch(input, init);

/** Outfits: manual (create/list/get/delete) and AI-suggested (`outfit:recommend` results, daily and per-event suggestions). */
@Module({
  imports: [ConfigModule.forFeature(weatherConfig)],
  controllers: [OutfitController],
  providers: [
    OutfitService,
    OutfitWearService,
    OutfitViewService,
    OutfitRecommendResultHandler,
    RecommendationInputService,
    RecommendationService,
    WeatherClient,
    { provide: WEATHER_FETCH, useValue: globalFetch },
  ],
  exports: [OutfitViewService],
})
export class OutfitModule {}
