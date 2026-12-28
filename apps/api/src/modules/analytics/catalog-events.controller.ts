import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EmailVerifiedGuard } from '../user/guards/email-verified.guard';
import { CatalogEventsService } from './catalog-events.service';
import { TrackCatalogEventDto } from './dto/analytics.dto';

const ONE_MINUTE_MS = 60_000;

/** Where the shopper app reports an impression or a click on a vendor's item (API_DESIGN.md §9). */
@ApiTags('analytics')
@ApiBearerAuth()
@Controller('catalog/events')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard)
export class CatalogEventsController {
  constructor(private readonly events: CatalogEventsService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 120, ttl: ONE_MINUTE_MS } })
  @ApiOperation({ summary: 'Report an impression or a click on a catalog item (best effort)' })
  @ApiNoContentResponse({ description: 'Accepted, or ignored; the answer is the same either way' })
  async track(@CurrentUser() user: AuthUser, @Body() dto: TrackCatalogEventDto): Promise<void> {
    await this.events.track(user.id, dto);
  }
}
