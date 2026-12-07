import { Module } from '@nestjs/common';
import { EmailVerifiedGuard } from '../user/guards/email-verified.guard';
import { VendorCatalogController } from './vendor-catalog.controller';
import { VendorCatalogService } from './vendor-catalog.service';
import { VendorController } from './vendor.controller';
import { VendorService } from './vendor.service';

/** Vendor accounts, API keys and the catalog (BL-056, BL-057); size charts and analytics follow. */
@Module({
  controllers: [VendorController, VendorCatalogController],
  providers: [VendorService, VendorCatalogService, EmailVerifiedGuard],
})
export class VendorModule {}
