import { createZodDto } from 'nestjs-zod';
import { resetPasswordSchema } from '@serendeva/types';

export class ResetPasswordDto extends createZodDto(resetPasswordSchema) {}
