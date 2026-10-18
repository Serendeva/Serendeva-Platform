import { createZodDto } from 'nestjs-zod';
import { avatarTryOnRequestSchema } from '@serendeva/types';

export class AvatarTryOnRequestDto extends createZodDto(avatarTryOnRequestSchema) {}
