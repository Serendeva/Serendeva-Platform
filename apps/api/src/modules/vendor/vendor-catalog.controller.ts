import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ROLES, type CatalogItemResponse, type SuccessResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { paginated } from '../../common/http/response.util';
import { StorageService } from '../../infrastructure/storage/storage.service';
import {
  CreateCatalogItemDto,
  ListCatalogQueryDto,
  PatchCatalogItemDto,
  toCatalogItemResponse,
  type CatalogItemRow,
} from './dto/catalog.dto';
import { VendorCatalogService } from './vendor-catalog.service';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches StorageService's own cap (defense in depth)
const WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/** The caller's vendor catalog (API_DESIGN.md §9). Any vendor member may manage it. */
@ApiTags('vendors')
@ApiBearerAuth()
@Controller('vendors/me/catalog')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(ROLES.VENDOR_MEMBER, ROLES.VENDOR_ADMIN)
@ApiForbiddenResponse({ description: 'Not a vendor member, or (writes) the vendor is deactivated' })
export class VendorCatalogController {
  constructor(
    private readonly catalog: VendorCatalogService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @Throttle(WRITE_THROTTLE)
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Add a catalog item with its photo (multipart field `image`)' })
  @ApiCreatedResponse({ description: 'The new item' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCatalogItemDto,
    @UploadedFile() image: Express.Multer.File | undefined,
  ): Promise<CatalogItemResponse> {
    // Multer does not reject a missing file; fail before any row exists.
    if (!image) throw new BadRequestException('image file is required');
    return this.respond(await this.catalog.create(user.id, dto, image));
  }

  @Get()
  @ApiOperation({ summary: "List the vendor's catalog items (paginated)" })
  @ApiOkResponse({ description: 'One page of items; `meta.pagination` has the totals' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListCatalogQueryDto,
  ): Promise<SuccessResponse<CatalogItemResponse[]>> {
    const { items, meta } = await this.catalog.list(user.id, query);
    return paginated(await Promise.all(items.map((item) => this.respond(item))), meta);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One catalog item' })
  @ApiNotFoundResponse({ description: 'Missing, or not this vendor’s' })
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<CatalogItemResponse> {
    return this.respond(await this.catalog.get(user.id, id));
  }

  @Put(':id')
  @Throttle(WRITE_THROTTLE)
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Replace every field; a new photo is optional' })
  @ApiOkResponse({ description: 'The updated item' })
  @ApiNotFoundResponse({ description: 'Missing, or not this vendor’s' })
  async replace(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateCatalogItemDto,
    @UploadedFile() image: Express.Multer.File | undefined,
  ): Promise<CatalogItemResponse> {
    return this.respond(await this.catalog.replace(user.id, id, dto, image));
  }

  @Patch(':id')
  @Throttle(WRITE_THROTTLE)
  @ApiOperation({ summary: 'Change some fields, such as stock or price' })
  @ApiOkResponse({ description: 'The updated item' })
  @ApiNotFoundResponse({ description: 'Missing, or not this vendor’s' })
  async patch(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PatchCatalogItemDto,
  ): Promise<CatalogItemResponse> {
    return this.respond(await this.catalog.patch(user.id, id, dto));
  }

  @Delete(':id')
  @Throttle(WRITE_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a catalog item and its photo' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'Missing, or not this vendor’s' })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.catalog.remove(user.id, id);
  }

  private respond(row: CatalogItemRow): Promise<CatalogItemResponse> {
    return toCatalogItemResponse(row, (key) => this.storage.getSignedUrl(key));
  }
}
