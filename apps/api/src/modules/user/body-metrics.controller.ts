import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { BodyMetricsResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BodyMetricsService } from './body-metrics.service';
import { UpsertBodyMetricsDto } from './dto/upsert-body-metrics.dto';
import { BodyDataConsentGuard } from './guards/body-data-consent.guard';

/** Consumer-private: only ever the caller's own row, never exposed to vendor/B2B routes. */
@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/body-metrics')
@UseGuards(JwtAuthGuard)
export class BodyMetricsController {
  constructor(private readonly bodyMetrics: BodyMetricsService) {}

  @Put()
  @HttpCode(HttpStatus.OK)
  @UseGuards(BodyDataConsentGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create or update manual body measurements (requires consent)' })
  upsert(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpsertBodyMetricsDto,
  ): Promise<BodyMetricsResponse> {
    return this.bodyMetrics.upsert(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Get the current body measurements' })
  get(@CurrentUser() user: AuthUser): Promise<BodyMetricsResponse> {
    return this.bodyMetrics.get(user.id);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Delete the current body measurements' })
  remove(@CurrentUser() user: AuthUser): Promise<void> {
    return this.bodyMetrics.remove(user.id);
  }
}
