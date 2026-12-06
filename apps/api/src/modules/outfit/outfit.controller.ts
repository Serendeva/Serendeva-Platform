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
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { OutfitResponse, SuccessResponse, WearEntryResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { paginated } from '../../common/http/response.util';
import { getTraceId } from '../../common/http/trace-id.util';
import { Idempotent } from '../../common/idempotency/idempotent.decorator';
import { CreateOutfitDto } from './dto/create-outfit.dto';
import { DailySuggestionsQueryDto } from './dto/daily-suggestions-query.dto';
import { EventSuggestionsBodyDto } from './dto/event-suggestions-body.dto';
import { WearOutfitDto } from './dto/wear-outfit.dto';
import { OutfitListQueryDto } from './dto/outfit-list-query.dto';
import { OutfitService } from './outfit.service';
import { OutfitWearService } from './outfit-wear.service';
import { RecommendationService } from './recommendation/recommendation.service';

/** Outfits: manual ones built from the caller's wardrobe, and AI daily suggestions. */
@ApiTags('outfits')
@ApiBearerAuth()
@Controller('outfits')
@UseGuards(JwtAuthGuard)
export class OutfitController {
  constructor(
    private readonly outfits: OutfitService,
    private readonly wears: OutfitWearService,
    private readonly recommendations: RecommendationService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Idempotent()
  @ApiOperation({ summary: 'Create an outfit from your wardrobe garments (in the order given)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOutfitDto): Promise<OutfitResponse> {
    return this.outfits.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: "List the caller's outfits, newest first" })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: OutfitListQueryDto,
  ): Promise<SuccessResponse<OutfitResponse[]>> {
    const { items, meta } = await this.outfits.list(user.id, query);
    return paginated(items, meta);
  }

  @Get('suggestions/daily')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: "Today's outfit suggestions from your closet (ready now, or a queued run)",
  })
  @ApiOkResponse({ description: "Today's finished suggestions (possibly none)" })
  @ApiAcceptedResponse({
    description: 'A run was started or is in flight; track it via job events',
  })
  async dailySuggestions(
    @CurrentUser() user: AuthUser,
    @Query() query: DailySuggestionsQueryDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OutfitResponse[] | { jobId: string }> {
    const result = await this.recommendations.getDaily(
      user.id,
      { refresh: query.refresh ?? false },
      getTraceId(req),
    );
    if (result.kind === 'queued') {
      res.status(HttpStatus.ACCEPTED);
      return { jobId: result.jobId };
    }
    return result.outfits;
  }

  @Post('suggestions/event')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Outfit suggestions for one of your calendar events (ready now, or a queued run)',
  })
  @ApiOkResponse({ description: "The event's finished suggestions (possibly none)" })
  @ApiAcceptedResponse({
    description: 'A run was started or is in flight; track it via job events',
  })
  async eventSuggestions(
    @CurrentUser() user: AuthUser,
    @Body() dto: EventSuggestionsBodyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OutfitResponse[] | { jobId: string }> {
    const result = await this.recommendations.getForEvent(
      user.id,
      dto.calendarEventId,
      { refresh: dto.refresh ?? false },
      getTraceId(req),
    );
    if (result.kind === 'queued') {
      res.status(HttpStatus.ACCEPTED);
      return { jobId: result.jobId };
    }
    return result.outfits;
  }

  @Get(':id')
  @ApiOperation({ summary: "Get one of the caller's outfits" })
  @ApiParam({ name: 'id', description: 'Outfit id' })
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<OutfitResponse> {
    return this.outfits.get(user.id, id);
  }

  @Post(':id/save')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Keep a suggested outfit (idempotent; counts toward the 500-outfit allowance)',
  })
  @ApiParam({ name: 'id', description: 'Outfit id' })
  save(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<OutfitResponse> {
    return this.outfits.save(user.id, id);
  }

  @Post(':id/wear')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Mark an outfit as worn today (once per outfit per UTC day)' })
  @ApiCreatedResponse({ description: 'The wear was recorded' })
  @ApiOkResponse({ description: 'Already worn today: the existing entry' })
  @ApiParam({ name: 'id', description: 'Outfit id' })
  async wear(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: WearOutfitDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<WearEntryResponse> {
    const { entry, created } = await this.wears.wear(user.id, id, dto);
    if (!created) res.status(HttpStatus.OK);
    return entry;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Delete an outfit (and its cached try-on renders)' })
  @ApiParam({ name: 'id', description: 'Outfit id' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.outfits.remove(user.id, id);
  }
}
