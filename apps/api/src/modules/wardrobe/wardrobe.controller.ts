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
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { Garment } from '@serendeva/database';
import type { SuccessResponse } from '@serendeva/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { paginated } from '../../common/http/response.util';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { WardrobeService } from './wardrobe.service';
import { CreateGarmentDto } from './dto/create-garment.dto';
import { UpdateGarmentDto } from './dto/update-garment.dto';
import { ListGarmentsQueryDto } from './dto/list-garments-query.dto';
import { GarmentResponseDto } from './dto/garment-response.dto';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches StorageService's own cap (defense in depth)

@ApiTags('wardrobe')
@Controller('wardrobe')
@UseGuards(JwtAuthGuard)
export class WardrobeController {
  constructor(
    private readonly wardrobe: WardrobeService,
    private readonly storage: StorageService,
  ) {}

  @Get('garments')
  @ApiOperation({ summary: "List the caller's garments" })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListGarmentsQueryDto,
  ): Promise<SuccessResponse<Record<string, unknown>[]>> {
    const { items, meta } = await this.wardrobe.listGarments(user.id, query);
    const data = await Promise.all(
      items.map((g) => GarmentResponseDto.from(g, (k) => this.storage.getSignedUrl(k))),
    );
    // Uses the established `paginated()` envelope helper (response.util.ts) rather than the brief's
    // raw `{ data, meta }` literal -- the latter lacks `success: true` and TransformInterceptor would
    // then double-wrap it as `{ success: true, data: { data, meta } }`, violating CLAUDE.md's
    // `{ success, data, meta? }` envelope contract. Deviation from the brief, noted in the task report.
    return paginated(data, meta);
  }

  @Post('garments')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiOperation({ summary: 'Upload a new garment photo for processing' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateGarmentDto,
    @UploadedFile() image: Express.Multer.File,
    @Req() req: Request,
  ): Promise<Record<string, unknown>> {
    const traceId = (req as Request & { id?: string | number }).id?.toString() ?? 'unknown';
    const garment = await this.wardrobe.createGarment(user.id, dto, image, traceId);
    return GarmentResponseDto.from(garment, (k) => this.storage.getSignedUrl(k));
  }

  @Get('garments/:id')
  @ApiOperation({ summary: 'Get garment details' })
  async get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<Record<string, unknown>> {
    const garment = await this.wardrobe.getGarment(user.id, id);
    return GarmentResponseDto.from(garment, (k) => this.storage.getSignedUrl(k));
  }

  @Patch('garments/:id')
  @ApiOperation({ summary: 'Update garment details' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateGarmentDto,
  ): Promise<Record<string, unknown>> {
    const garment = await this.wardrobe.updateGarment(user.id, id, dto);
    return GarmentResponseDto.from(garment, (k) => this.storage.getSignedUrl(k));
  }

  @Delete('garments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a garment from the wardrobe' })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.wardrobe.deleteGarment(user.id, id);
  }

  @Get('garments/:id/3d')
  @ApiOperation({
    summary: '3D asset URLs for a garment (always empty -- 3D generation is out of scope)',
  })
  async get3d(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ meshUrl: null; thumbnailUrl: null; available: false }> {
    await this.wardrobe.getGarment(user.id, id); // ownership check, 404s if not found/owned
    return { meshUrl: null, thumbnailUrl: null, available: false };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Wardrobe statistics (counts by category, most worn)' })
  async stats(
    @CurrentUser() user: AuthUser,
  ): Promise<{ totalCount: number; byCategory: Record<string, number>; mostWorn: Garment[] }> {
    return this.wardrobe.getStats(user.id);
  }
}
