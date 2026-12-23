import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ROLES, type VendorApiKeyCreated, type VendorResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { EmailVerifiedGuard } from '../user/guards/email-verified.guard';
import { RegisterVendorDto } from './dto/register-vendor.dto';
import { VendorResponseDto } from './dto/vendor-response.dto';
import { VendorService } from './vendor.service';

const ONE_HOUR_MS = 3_600_000;

/**
 * B2B vendor accounts (API_DESIGN.md §9). The first routes in the API that use `@Roles`: `RolesGuard`
 * is on the whole controller, and a route without `@Roles` (register) stays open to any signed-in user.
 */
@ApiTags('vendors')
@ApiBearerAuth()
@Controller('vendors')
@UseGuards(JwtAuthGuard, RolesGuard)
export class VendorController {
  constructor(private readonly vendors: VendorService) {}

  @Post('register')
  @UseGuards(EmailVerifiedGuard)
  @Throttle({ default: { limit: 5, ttl: ONE_HOUR_MS } })
  @ApiOperation({ summary: 'Register a vendor; the caller becomes its admin' })
  @ApiCreatedResponse({ description: 'The new vendor' })
  async register(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterVendorDto,
  ): Promise<VendorResponse> {
    return VendorResponseDto.from(await this.vendors.register(user.id, dto));
  }

  @Get('me')
  @Roles(ROLES.VENDOR_MEMBER, ROLES.VENDOR_ADMIN)
  @ApiOperation({ summary: "The caller's vendor profile" })
  @ApiOkResponse({ description: 'The vendor profile' })
  @ApiForbiddenResponse({ description: 'The caller is not a vendor member' })
  async me(@CurrentUser() user: AuthUser): Promise<VendorResponse> {
    return VendorResponseDto.from(await this.vendors.getMine(user.id));
  }

  @Post('me/api-keys')
  @Roles(ROLES.VENDOR_ADMIN)
  @Throttle({ default: { limit: 5, ttl: ONE_HOUR_MS } })
  // The body carries a secret that is shown once: no cache (browser, proxy) may keep a copy.
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Mint the API key (shown once); a previous key stops working' })
  @ApiCreatedResponse({ description: 'The plaintext key, in this response only' })
  @ApiForbiddenResponse({
    description: 'The caller is not a vendor admin, or the vendor is deactivated',
  })
  async createApiKey(@CurrentUser() user: AuthUser): Promise<VendorApiKeyCreated> {
    return this.vendors.createApiKey(user.id);
  }

  @Delete('me/api-keys')
  @Roles(ROLES.VENDOR_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 5, ttl: ONE_HOUR_MS } })
  @ApiOperation({ summary: 'Revoke the API key: it stops working at once (idempotent)' })
  @ApiNoContentResponse({ description: 'No key is stored any more' })
  @ApiForbiddenResponse({ description: 'The caller is not a vendor admin' })
  async revokeApiKey(@CurrentUser() user: AuthUser): Promise<void> {
    await this.vendors.revokeApiKey(user.id);
  }
}
