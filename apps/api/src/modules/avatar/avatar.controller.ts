import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { AvatarService } from './avatar.service';
import { AvatarResponseDto } from './dto/avatar-response.dto';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches StorageService's own cap (defense in depth)

@ApiTags('avatar')
@Controller('avatar')
@UseGuards(JwtAuthGuard)
export class AvatarController {
  constructor(
    private readonly avatar: AvatarService,
    private readonly storage: StorageService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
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
    @Req() req: Request,
  ): Promise<Record<string, unknown>> {
    const traceId = (req as Request & { id?: string | number }).id?.toString() ?? 'unknown';
    const avatar = await this.avatar.createOrRegenerate(
      user.id,
      { frontPhoto: files?.frontPhoto?.[0], sidePhoto: files?.sidePhoto?.[0] },
      traceId,
    );
    return AvatarResponseDto.from(avatar, (k) => this.storage.getSignedUrl(k));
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
