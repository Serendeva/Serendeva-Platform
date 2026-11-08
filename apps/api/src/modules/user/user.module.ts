import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountDeletionService } from './account-deletion.service';
import { BodyDetectService } from './body-detect/body-detect.service';
import { BodyMeasureResultHandler } from './body-detect/body-measure-result.handler';
import { BodyPhotoCleanupListener } from './body-detect/body-photo-cleanup.listener';
import { BodyMetricsController } from './body-metrics.controller';
import { BodyMetricsService } from './body-metrics.service';
import { BodyDataConsentGuard } from './guards/body-data-consent.guard';
import { EmailVerifiedGuard } from './guards/email-verified.guard';
import { PreferencesController } from './preferences.controller';
import { PreferencesService } from './preferences.service';
import { UserController } from './user.controller';
import { UserService } from './user.service';

/** User module — profile + consumer-private body metrics (manual and photo-detected) and style preferences (never exposed to vendors). */
@Module({
  imports: [AuthModule],
  controllers: [UserController, BodyMetricsController, PreferencesController],
  providers: [
    UserService,
    AccountDeletionService,
    BodyMetricsService,
    PreferencesService,
    BodyDataConsentGuard,
    EmailVerifiedGuard,
    BodyDetectService,
    BodyMeasureResultHandler,
    BodyPhotoCleanupListener,
  ],
  exports: [UserService, BodyDataConsentGuard],
})
export class UserModule {}
