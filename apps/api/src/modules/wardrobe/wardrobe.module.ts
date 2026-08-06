import { Module } from '@nestjs/common';
import { WardrobeController } from './wardrobe.controller';
import { WardrobeService } from './wardrobe.service';
import { GarmentResultHandler } from './garment-result.handler';

/** Wardrobe module — garment CRUD + garment:process enqueue + idempotent results. Phase 1. */
@Module({
  controllers: [WardrobeController],
  providers: [WardrobeService, GarmentResultHandler],
})
export class WardrobeModule {}
