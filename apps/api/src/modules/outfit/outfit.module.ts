import { Module } from '@nestjs/common';
import { OutfitController } from './outfit.controller';
import { OutfitViewService } from './outfit-view.service';
import { OutfitService } from './outfit.service';

/** Manual outfits (create/list/get/delete). Recommendation strategies + `outfit:recommend` come later. */
@Module({
  controllers: [OutfitController],
  providers: [OutfitService, OutfitViewService],
  exports: [OutfitViewService],
})
export class OutfitModule {}
