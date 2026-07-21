import { createZodDto } from 'nestjs-zod';
import { googleAuthSchema } from '@serendeva/types';

export class GoogleAuthDto extends createZodDto(googleAuthSchema) {}
