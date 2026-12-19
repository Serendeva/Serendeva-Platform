import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiAcceptedResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { TryOnQueuedResponse, TryOnRenderResponse } from '@serendeva/types';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Idempotent } from '../../common/idempotency/idempotent.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { getTraceId } from '../../common/http/trace-id.util';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { AvatarService } from './avatar.service';
import { AvatarCreateDto } from './dto/avatar-create.dto';
import { AvatarResponseDto } from './dto/avatar-response.dto';
import { AvatarTryOnRequestDto } from './dto/avatar-try-on-request.dto';
import { TryOnService } from './try-on/try-on.service';
import { BodyDataConsentGuard } from '../user/guards/body-data-consent.guard';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches StorageService's own cap (defense in depth)

@ApiTags('avatar')
@ApiBearerAuth()
@Controller('avatar')
@UseGuards(JwtAuthGuard)
export class AvatarController {
  constructor(
    private readonly avatar: AvatarService,
    private readonly tryOn: TryOnService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  // Photos and saved body metrics are body data (GDPR biometric): no consent, no processing. Guards run
  // before interceptors, so without consent the upload is never even parsed.
  @UseGuards(BodyDataConsentGuard)
  // Above the multer interceptor on purpose: it must run first so the fingerprint covers the photos.
  @Idempotent()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'frontPhoto', maxCount: 1 },
        { name: 'sidePhoto', maxCount: 1 },
      ],
      { limits: { fileSize: MAX_UPLOAD_BYTES } },
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create or regenerate the current avatar' })
  async create(
    @CurrentUser() user: AuthUser,
    @UploadedFiles()
    files: { frontPhoto?: Express.Multer.File[]; sidePhoto?: Express.Multer.File[] } | undefined,
    @Body() dto: AvatarCreateDto,
    @Req() req: Request,
  ): Promise<Record<string, unknown>> {
    const avatar = await this.avatar.createOrRegenerate(
      user.id,
      {
        frontPhoto: files?.frontPhoto?.[0],
        sidePhoto: files?.sidePhoto?.[0],
        heightCm: dto.heightCm,
      },
      getTraceId(req),
    );
    return AvatarResponseDto.from(avatar, (k) => this.storage.getSignedUrl(k));
  }

  @Post('try-on')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Render an outfit on the avatar (cached render, or a queued job)' })
  @ApiOkResponse({ description: 'A fresh cached render matching the avatar, outfit and options' })
  @ApiAcceptedResponse({ description: 'A render was queued; track it via job events' })
  async requestTryOn(
    @CurrentUser() user: AuthUser,
    @Body() dto: AvatarTryOnRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TryOnQueuedResponse | TryOnRenderResponse> {
    const result = await this.tryOn.request(user.id, dto, getTraceId(req));
    if (result.kind === 'cached') res.status(HttpStatus.OK);
    return result.body;
  }

  @Get()
  @ApiOperation({ summary: 'Get the current avatar status and asset URLs' })
  async get(@CurrentUser() user: AuthUser): Promise<Record<string, unknown>> {
    const avatar = await this.avatar.getAvatar(user.id);
    return AvatarResponseDto.from(avatar, (k) => this.storage.getSignedUrl(k));
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete the current avatar' })
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    await this.avatar.deleteAvatar(user.id);
  }
}
