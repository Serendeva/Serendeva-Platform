import { Controller, Get, HttpStatus, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { GoogleCalendarSyncService } from './google-calendar-sync.service';
import { GoogleCallbackQueryDto } from './dto/google-callback-query.dto';

/**
 * Google's OAuth redirect target. Kept in its own controller because it is the one calendar
 * route that CANNOT sit behind JwtAuthGuard -- it is loaded by the user's browser, which has
 * no bearer token. The signed `state` parameter authenticates it instead.
 */
@ApiTags('calendar')
@Controller('calendar/sync/google')
export class GoogleCalendarCallbackController {
  constructor(private readonly googleSync: GoogleCalendarSyncService) {}

  @Get('callback')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'OAuth redirect target for Google Calendar consent (redirects back to the app)',
  })
  async callback(@Query() query: GoogleCallbackQueryDto, @Res() res: Response): Promise<void> {
    res.redirect(HttpStatus.FOUND, await this.googleSync.completeAuthorization(query));
  }
}
