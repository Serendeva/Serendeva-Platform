import { createZodDto } from 'nestjs-zod';
import { refreshSchema } from '@serendeva/types';

export class RefreshDto extends createZodDto(refreshSchema) {}
