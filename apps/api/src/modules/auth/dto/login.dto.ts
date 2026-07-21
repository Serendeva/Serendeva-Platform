import { createZodDto } from 'nestjs-zod';
import { loginSchema } from '@serendeva/types';

export class LoginDto extends createZodDto(loginSchema) {}
