import { Module } from '@nestjs/common';
import { BodyMetricsController } from './body-metrics.controller';
import { BodyMetricsService } from './body-metrics.service';
import { BodyDataConsentGuard } from './guards/body-data-consent.guard';
import { UserController } from './user.controller';
import { UserService } from './user.service';

/** User module — profile + consumer-private body metrics (never exposed to vendors). */
@Module({
  controllers: [UserController, BodyMetricsController],
  providers: [UserService, BodyMetricsService, BodyDataConsentGuard],
  exports: [UserService, BodyDataConsentGuard],
})
export class UserModule {}
