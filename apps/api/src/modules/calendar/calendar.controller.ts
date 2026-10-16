import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  CalendarConnectionStatus,
  CalendarEvent,
  CalendarEventOutfit,
  GoogleCalendarSyncResult,
  SuccessResponse,
} from '@serendeva/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { paginated } from '../../common/http/response.util';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { CalendarService } from './calendar.service';
import { GoogleCalendarSyncService } from './google-calendar-sync.service';
import { CreateCalendarEventDto } from './dto/create-calendar-event.dto';
import { UpdateCalendarEventDto } from './dto/update-calendar-event.dto';
import { ListCalendarEventsQueryDto } from './dto/list-calendar-events-query.dto';
import { EventOutfitsQueryDto } from './dto/event-outfits-query.dto';
import {
  CalendarEventOutfitResponseDto,
  CalendarEventResponseDto,
} from './dto/calendar-event-response.dto';

@ApiTags('calendar')
@Controller('calendar')
@UseGuards(JwtAuthGuard)
export class CalendarController {
  constructor(
    private readonly calendar: CalendarService,
    private readonly googleSync: GoogleCalendarSyncService,
    private readonly storage: StorageService,
  ) {}

  @Get('events')
  @ApiOperation({ summary: "List the caller's events (app-created + synced from Google)" })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListCalendarEventsQueryDto,
  ): Promise<SuccessResponse<CalendarEvent[]>> {
    const { items, meta } = await this.calendar.listEvents(user.id, query);
    return paginated(items.map(CalendarEventResponseDto.from), meta);
  }

  @Post('events')
  @ApiOperation({ summary: 'Create a new event' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCalendarEventDto,
  ): Promise<CalendarEvent> {
    return CalendarEventResponseDto.from(await this.calendar.createEvent(user.id, dto));
  }

  @Get('events/:id')
  @ApiOperation({ summary: 'Get event details' })
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<CalendarEvent> {
    return CalendarEventResponseDto.from(await this.calendar.getEvent(user.id, id));
  }

  @Patch('events/:id')
  @ApiOperation({ summary: 'Update event details' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateCalendarEventDto,
  ): Promise<CalendarEvent> {
    return CalendarEventResponseDto.from(await this.calendar.updateEvent(user.id, id, dto));
  }

  @Delete('events/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an event' })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.calendar.deleteEvent(user.id, id);
  }

  @Get('events/:id/outfits')
  @ApiOperation({ summary: 'Outfits planned for a specific event' })
  async outfits(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: EventOutfitsQueryDto,
  ): Promise<SuccessResponse<CalendarEventOutfit[]>> {
    const { items, meta } = await this.calendar.listEventOutfits(user.id, id, query);
    const data = await Promise.all(
      items.map((row) =>
        CalendarEventOutfitResponseDto.from(row, (k) => this.storage.getSignedUrl(k)),
      ),
    );
    return paginated(data, meta);
  }

  @Get('sync/google')
  @ApiOperation({ summary: 'Google Calendar connection status' })
  async googleStatus(@CurrentUser() user: AuthUser): Promise<CalendarConnectionStatus> {
    return this.googleSync.getStatus(user.id);
  }

  @Post('sync/google')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Sync Google Calendar now, or return the consent URL to open when it is not connected yet',
  })
  async googleSyncNow(@CurrentUser() user: AuthUser): Promise<GoogleCalendarSyncResult> {
    return this.googleSync.syncOrAuthorize(user.id);
  }

  @Delete('sync/google')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Disconnect Google Calendar (revokes the grant and removes imported events)',
  })
  async googleDisconnect(@CurrentUser() user: AuthUser): Promise<void> {
    await this.googleSync.disconnect(user.id);
  }
}
