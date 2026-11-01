import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { BodyMetricsDetectResponse, BodyMetricsResponse } from '@serendeva/types';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { getTraceId } from '../../common/http/trace-id.util';
import { Idempotent } from '../../common/idempotency/idempotent.decorator';
import { BodyDetectService } from './body-detect/body-detect.service';
import { BodyMetricsService } from './body-metrics.service';
import { DetectBodyMetricsDto } from './dto/detect-body-metrics.dto';
import { UpsertBodyMetricsDto } from './dto/upsert-body-metrics.dto';
import { BodyDataConsentGuard } from './guards/body-data-consent.guard';
import { EmailVerifiedGuard } from './guards/email-verified.guard';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches StorageService's own cap (defense in depth)

/** Consumer-private: only ever the caller's own row, never exposed to vendor/B2B routes. */
@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/body-metrics')
@UseGuards(JwtAuthGuard)
export class BodyMetricsController {
  constructor(
    private readonly bodyMetrics: BodyMetricsService,
    private readonly bodyDetect: BodyDetectService,
  ) {}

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

  @Post('detect')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  // Guards run before the interceptors, so without consent (or a verified email) the photos are never parsed.
  @UseGuards(BodyDataConsentGuard, EmailVerifiedGuard)
  // Above the multer interceptor on purpose: it must run first so the fingerprint covers the photos.
  @Idempotent()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'frontPhoto', maxCount: 1 },
        { name: 'sidePhoto', maxCount: 1 },
      ],
      { limits: { fileSize: MAX_UPLOAD_BYTES } },
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Measure the body from a front and a side photo (queued job; photos are transient)',
  })
  detect(
    @CurrentUser() user: AuthUser,
    @UploadedFiles()
    files: { frontPhoto?: Express.Multer.File[]; sidePhoto?: Express.Multer.File[] } | undefined,
    @Body() dto: DetectBodyMetricsDto,
    @Req() req: Request,
  ): Promise<BodyMetricsDetectResponse> {
    return this.bodyDetect.detect(
      user.id,
      { frontPhoto: files?.frontPhoto?.[0], sidePhoto: files?.sidePhoto?.[0] },
      dto,
      getTraceId(req),
    );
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
