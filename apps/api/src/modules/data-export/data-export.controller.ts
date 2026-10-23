import { Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { DataExportStatusResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { getTraceId } from '../../common/http/trace-id.util';
import { DataExportService } from './data-export.service';

/** "Download my data": only ever the caller's own export, never on a vendor/B2B route. */
@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/data-export')
@UseGuards(JwtAuthGuard)
export class DataExportController {
  constructor(private readonly exports: DataExportService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @ApiOperation({
    summary: 'Start an export of all your data',
    description:
      'Queues a job that writes your data as one JSON file. Poll GET for the download link. ' +
      'One export at a time and 3 per rolling 24 hours.',
  })
  @ApiAcceptedResponse({ description: 'The export was queued (status PENDING)' })
  @ApiConflictResponse({ description: 'EXPORT_ALREADY_RUNNING' })
  @ApiTooManyRequestsResponse({
    description: 'RATE_LIMIT_EXCEEDED: the daily export limit is used',
  })
  request(@CurrentUser() user: AuthUser, @Req() req: Request): Promise<DataExportStatusResponse> {
    return this.exports.request(user.id, getTraceId(req));
  }

  @Get()
  @ApiOperation({
    summary: 'Get your latest data export',
    description:
      'PENDING, READY (with a download link valid for 1 hour), FAILED or EXPIRED (files are kept 7 days).',
  })
  @ApiOkResponse({ description: 'The newest export of the caller' })
  @ApiNotFoundResponse({ description: 'EXPORT_NOT_FOUND: nothing was ever requested' })
  getLatest(@CurrentUser() user: AuthUser): Promise<DataExportStatusResponse> {
    return this.exports.getLatest(user.id);
  }
}
