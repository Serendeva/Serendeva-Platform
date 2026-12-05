import { Module } from '@nestjs/common';
import { EmailVerifiedGuard } from '../user/guards/email-verified.guard';
import { VendorController } from './vendor.controller';
import { VendorService } from './vendor.service';

/** Vendor accounts and API keys; the catalog, size charts and analytics follow (BL-057 onward). */
@Module({
  controllers: [VendorController],
  providers: [VendorService, EmailVerifiedGuard],
})
export class VendorModule {}
