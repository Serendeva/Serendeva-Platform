import { createZodDto } from 'nestjs-zod';
import { verifyEmailSchema } from '@serendeva/types';

export class VerifyEmailDto extends createZodDto(verifyEmailSchema) {}
