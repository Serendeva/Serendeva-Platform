import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ROLES, type VendorAnalyticsResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AnalyticsService } from './analytics.service';
import { VendorAnalyticsQueryDto } from './dto/analytics.dto';

const ONE_MINUTE_MS = 60_000;
const NO_STORE = 'no-store';

/** The vendor dashboard's aggregates, for a signed-in vendor member (API_DESIGN.md §9). */
@ApiTags('analytics')
@ApiBearerAuth()
@Controller('vendors/me/analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
export class VendorAnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  @Roles(ROLES.VENDOR_MEMBER, ROLES.VENDOR_ADMIN)
  @Throttle({ default: { limit: 30, ttl: ONE_MINUTE_MS } })
  @Header('Cache-Control', NO_STORE)
  @ApiOperation({ summary: "The vendor's k-anonymized analytics for one month" })
  @ApiOkResponse({
    description: 'Totals, top categories and size distribution; small buckets are suppressed',
  })
  @ApiForbiddenResponse({ description: 'The caller is not a vendor member' })
  async mine(
    @CurrentUser() user: AuthUser,
    @Query() query: VendorAnalyticsQueryDto,
  ): Promise<VendorAnalyticsResponse> {
    return this.analytics.forVendorMember(user.id, query.period);
  }
}
