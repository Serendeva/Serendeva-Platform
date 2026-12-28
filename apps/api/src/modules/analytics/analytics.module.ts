import { Module } from '@nestjs/common';
import { EmailVerifiedGuard } from '../user/guards/email-verified.guard';
import { AnalyticsService } from './analytics.service';
import { VendorAnalyticsController } from './analytics.controller';
import { CatalogEventsController } from './catalog-events.controller';
import { CatalogEventsService } from './catalog-events.service';
import { VendorApiKeyGuard } from './guards/vendor-api-key.guard';
import { VendorApiAnalyticsController } from './vendor-api-analytics.controller';

/**
 * B2B analytics (BL-060): shoppers report impressions and clicks, vendors read k-anonymized aggregates
 * (k >= 20, DATA_LIFECYCLE.md §6) with a sign-in or with their API key.
 */
@Module({
  controllers: [CatalogEventsController, VendorAnalyticsController, VendorApiAnalyticsController],
  providers: [AnalyticsService, CatalogEventsService, VendorApiKeyGuard, EmailVerifiedGuard],
})
export class AnalyticsModule {}
