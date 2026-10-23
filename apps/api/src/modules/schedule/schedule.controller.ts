import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { ScheduleEntry, SuccessResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { paginated } from '../../common/http/response.util';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { CreateScheduleEntryDto } from './dto/create-schedule-entry.dto';
import { ListScheduleQueryDto } from './dto/list-schedule-query.dto';
import { ScheduleEntryResponseDto } from './dto/schedule-response.dto';
import { ScheduleService } from './schedule.service';

/** The caller's outfit plans: one outfit per day, and one per calendar event. Per-user only. */
@ApiTags('schedule')
@ApiBearerAuth()
@Controller('schedule')
@UseGuards(JwtAuthGuard)
export class ScheduleController {
  constructor(
    private readonly schedule: ScheduleService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Plan an outfit for a day, or for one of your events' })
  @ApiCreatedResponse({ description: 'The outfit was planned' })
  @ApiOkResponse({ description: 'The same outfit was already planned there: the existing entry' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateScheduleEntryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ScheduleEntry> {
    const { entry, created } = await this.schedule.create(user.id, dto);
    if (!created) res.status(HttpStatus.OK);
    return ScheduleEntryResponseDto.from(entry, (key) => this.storage.getSignedUrl(key));
  }

  @Get()
  @ApiOperation({
    summary: 'Planned outfits between two dates (at most 92 days), oldest day first',
  })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListScheduleQueryDto,
  ): Promise<SuccessResponse<ScheduleEntry[]>> {
    const { items, meta } = await this.schedule.list(user.id, query);
    const data = await Promise.all(
      items.map((row) =>
        ScheduleEntryResponseDto.from(row, (key) => this.storage.getSignedUrl(key)),
      ),
    );
    return paginated(data, meta);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Remove a planned outfit' })
  @ApiParam({ name: 'id', description: 'Schedule entry id' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.schedule.remove(user.id, id);
  }
}
