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
import type { SuccessResponse, WardrobeAnalysisResponse } from '@serendeva/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Idempotent } from '../../common/idempotency/idempotent.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { getTraceId } from '../../common/http/trace-id.util';
import { paginated } from '../../common/http/response.util';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { WardrobeService } from './wardrobe.service';
import { CreateGarmentDto } from './dto/create-garment.dto';
import { UpdateGarmentDto } from './dto/update-garment.dto';
import { ListGarmentsQueryDto } from './dto/list-garments-query.dto';
import { GarmentResponseDto } from './dto/garment-response.dto';

/** `WardrobeAnalysisResponse` as the DTO mapper produces it (garments are loosely typed records). */
type AnalysisBody = Omit<WardrobeAnalysisResponse, 'mostWorn' | 'forgotten'> & {
  mostWorn: Record<string, unknown>[];
  forgotten: Record<string, unknown>[];
};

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
  @ApiOperation({
    summary: "List the caller's garments (filter, name search, sort, paginate)",
  })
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
  // Above the multer interceptor on purpose: it must run first so the fingerprint covers the photo.
  @Idempotent()
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiOperation({ summary: 'Upload a new garment photo for processing' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateGarmentDto,
    @UploadedFile() image: Express.Multer.File | undefined,
    @Req() req: Request,
  ): Promise<Record<string, unknown>> {
    // Multer does NOT throw on an absent form field (only on limit violations like
    // fileSize) -- without this check `image` would be `undefined` here and
    // `validateUpload` would dereference `file.buffer.length` and throw a raw
    // TypeError (an uncaught 500), AFTER createGarment already created a Garment row
    // and burned a quota slot. Fail fast with a clean 400 before any DB row exists.
    if (!image) {
      throw new BadRequestException('image file is required');
    }
    const traceId = getTraceId(req);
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
  async stats(@CurrentUser() user: AuthUser): Promise<{
    totalCount: number;
    byCategory: Record<string, number>;
    mostWorn: Record<string, unknown>[];
  }> {
    const { totalCount, byCategory, mostWorn } = await this.wardrobe.getStats(user.id);
    // Unlike every other endpoint here, `mostWorn` must also go through
    // GarmentResponseDto.from -- otherwise raw R2 object keys (originalImageKey/
    // processedImageKey/thumbnailKey), jobId, and errorMessage leak straight to the client.
    const mostWornDto = await Promise.all(
      mostWorn.map((g) => GarmentResponseDto.from(g, (k) => this.storage.getSignedUrl(k))),
    );
    return { totalCount, byCategory, mostWorn: mostWornDto };
  }

  @Get('analysis')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Closet insights: wear counts, category/style mix, most worn and forgotten garments',
  })
  async analysis(@CurrentUser() user: AuthUser): Promise<AnalysisBody> {
    const { mostWorn, forgotten, ...figures } = await this.wardrobe.getAnalysis(user.id);
    const sign = (k: string): Promise<string> => this.storage.getSignedUrl(k);
    const [mostWornDto, forgottenDto] = await Promise.all([
      Promise.all(mostWorn.map((g) => GarmentResponseDto.from(g, sign))),
      Promise.all(forgotten.map((g) => GarmentResponseDto.from(g, sign))),
    ]);
    return { ...figures, mostWorn: mostWornDto, forgotten: forgottenDto };
  }
}
