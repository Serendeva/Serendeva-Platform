import { createZodDto } from 'nestjs-zod';
import { changePasswordSchema } from '@serendeva/types';

export class ChangePasswordDto extends createZodDto(changePasswordSchema) {}
