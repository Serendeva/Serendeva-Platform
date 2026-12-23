import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DataExportModule } from '../data-export/data-export.module';
import { AccountSuspensionService } from './account-suspension.service';

/**
 * Admin module — system administration (body metrics NEVER exposed here). Account suspension (#310)
 * has no HTTP route: operators run it through the `account` command (`src/cli/account.ts`).
 */
@Module({
  imports: [AuthModule, DataExportModule],
  providers: [AccountSuspensionService],
  exports: [AccountSuspensionService],
})
export class AdminModule {}
