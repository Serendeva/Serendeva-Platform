import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountDeletionService } from './account-deletion.service';
import { BodyMetricsController } from './body-metrics.controller';
import { BodyMetricsService } from './body-metrics.service';
import { BodyDataConsentGuard } from './guards/body-data-consent.guard';
import { PreferencesController } from './preferences.controller';
import { PreferencesService } from './preferences.service';
import { UserController } from './user.controller';
import { UserService } from './user.service';

/** User module — profile + consumer-private body metrics and style preferences (never exposed to vendors). */
@Module({
  imports: [AuthModule],
  controllers: [UserController, BodyMetricsController, PreferencesController],
  providers: [
    UserService,
    AccountDeletionService,
    BodyMetricsService,
    PreferencesService,
    BodyDataConsentGuard,
  ],
  exports: [UserService, BodyDataConsentGuard],
})
export class UserModule {}
