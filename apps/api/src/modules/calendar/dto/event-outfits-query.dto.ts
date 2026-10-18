import { createZodDto } from 'nestjs-zod';
import { paginationQuerySchema } from '@serendeva/types';

export class EventOutfitsQueryDto extends createZodDto(paginationQuerySchema) {}
