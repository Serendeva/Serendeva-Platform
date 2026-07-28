import { createZodDto } from 'nestjs-zod';
import { resetPasswordRequestSchema } from '@serendeva/types';

export class ResetPasswordRequestDto extends createZodDto(resetPasswordRequestSchema) {}
