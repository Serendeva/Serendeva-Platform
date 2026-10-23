import { Body, Controller, Delete, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, type AuthUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RegisterPushTokenDto } from './dto/register-push-token.dto';
import { UnregisterPushTokenDto } from './dto/unregister-push-token.dto';
import { PushTokenService } from './push-token.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications/push-tokens')
@UseGuards(JwtAuthGuard)
export class PushTokenController {
  constructor(private readonly tokens: PushTokenService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Register this phone for push notifications',
    description:
      'Idempotent. A token another account holds moves to the caller. At most 10 phones per ' +
      'account; the least recently registered go first.',
  })
  async register(@CurrentUser() user: AuthUser, @Body() dto: RegisterPushTokenDto): Promise<void> {
    await this.tokens.register(user.id, dto);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Stop pushing to this phone',
    description: 'The token is in the body, not the URL: a URL would be written to access logs.',
  })
  async unregister(
    @CurrentUser() user: AuthUser,
    @Body() dto: UnregisterPushTokenDto,
  ): Promise<void> {
    await this.tokens.unregister(user.id, dto.token);
  }
}
