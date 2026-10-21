import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  BodyDataConsentResponse,
  DeleteAccountResponse,
  UserProfileResponse,
} from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AccountDeletionService } from './account-deletion.service';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { SetBodyDataConsentDto } from './dto/set-body-data-consent.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserService } from './user.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(
    private readonly users: UserService,
    private readonly deletion: AccountDeletionService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get the current user profile' })
  getProfile(@CurrentUser() user: AuthUser): Promise<UserProfileResponse> {
    return this.users.getProfile(user.id);
  }

  @Patch()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Update profile (name, skin tone)' })
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserProfileResponse> {
    return this.users.updateProfile(user.id, dto);
  }

  @Put('consents/body-data')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Grant or revoke consent to collect body metrics and photos' })
  setBodyDataConsent(
    @CurrentUser() user: AuthUser,
    @Body() dto: SetBodyDataConsentDto,
  ): Promise<BodyDataConsentResponse> {
    return this.users.setBodyDataConsent(user.id, dto.granted);
  }

  @Delete()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 3, ttl: 600_000 } })
  @ApiOperation({
    summary: 'Delete the account (30-day grace period)',
    description:
      'Confirms identity with the password (or a Google ID token for Google-only accounts), ' +
      'deactivates the account and ends every session. The data is erased 30 days later; ' +
      'logging in again before then cancels the deletion.',
  })
  deleteAccount(
    @CurrentUser() user: AuthUser,
    @Body() dto: DeleteAccountDto,
  ): Promise<DeleteAccountResponse> {
    return this.deletion.request(user.id, dto);
  }
}
