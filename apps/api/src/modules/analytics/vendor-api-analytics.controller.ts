import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { VendorAnalyticsResponse } from '@serendeva/types';
import { AnalyticsService } from './analytics.service';
import { VendorAnalyticsQueryDto } from './dto/analytics.dto';
import {
  VENDOR_API_KEY_HEADER,
  VendorApiKeyGuard,
  type VendorApiKeyRequest,
} from './guards/vendor-api-key.guard';

const ONE_MINUTE_MS = 60_000;
const NO_STORE = 'no-store';

/** The same aggregates for a vendor's own server, opened by its API key instead of a sign-in. */
@ApiTags('analytics')
@Controller('vendor-api/analytics')
@UseGuards(VendorApiKeyGuard)
export class VendorApiAnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: ONE_MINUTE_MS } })
  @Header('Cache-Control', NO_STORE)
  @ApiHeader({ name: VENDOR_API_KEY_HEADER, required: true, description: "The vendor's API key" })
  @ApiOperation({ summary: "The vendor's k-anonymized analytics for one month, by API key" })
  @ApiOkResponse({
    description: 'Totals, top categories and size distribution; small buckets are suppressed',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_API_KEY: missing, malformed, unknown or revoked',
  })
  @ApiForbiddenResponse({ description: 'VENDOR_INACTIVE: the vendor is deactivated' })
  async byKey(
    @Req() request: VendorApiKeyRequest,
    @Query() query: VendorAnalyticsQueryDto,
  ): Promise<VendorAnalyticsResponse> {
    // The guard sets `vendorId` or throws, so a handler that runs always has one.
    return this.analytics.forVendor(request.vendorId as string, query.period);
  }
}
