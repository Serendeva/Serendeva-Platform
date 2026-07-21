import { createZodDto } from 'nestjs-zod';
import { registerSchema } from '@serendeva/types';

export class RegisterDto extends createZodDto(registerSchema) {}
