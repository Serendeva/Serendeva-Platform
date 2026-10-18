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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { OutfitResponse, SuccessResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { paginated } from '../../common/http/response.util';
import { CreateOutfitDto } from './dto/create-outfit.dto';
import { OutfitListQueryDto } from './dto/outfit-list-query.dto';
import { OutfitService } from './outfit.service';

/** Manual outfits built from the caller's own wardrobe (suggestions/save/wear come with the recommender). */
@ApiTags('outfits')
@ApiBearerAuth()
@Controller('outfits')
@UseGuards(JwtAuthGuard)
export class OutfitController {
  constructor(private readonly outfits: OutfitService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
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

  @Get(':id')
  @ApiOperation({ summary: "Get one of the caller's outfits" })
  @ApiParam({ name: 'id', description: 'Outfit id' })
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<OutfitResponse> {
    return this.outfits.get(user.id, id);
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
