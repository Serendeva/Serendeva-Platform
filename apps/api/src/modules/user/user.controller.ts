import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { BodyDataConsentResponse, UserProfileResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SetBodyDataConsentDto } from './dto/set-body-data-consent.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserService } from './user.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(private readonly users: UserService) {}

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
}
