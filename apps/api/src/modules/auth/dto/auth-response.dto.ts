import { createZodDto } from 'nestjs-zod';
import { authResponseSchema } from '@serendeva/types';

export class AuthResponseDto extends createZodDto(authResponseSchema) {}
