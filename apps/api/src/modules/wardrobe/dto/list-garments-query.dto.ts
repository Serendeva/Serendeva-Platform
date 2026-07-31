import { createZodDto } from 'nestjs-zod';
import { listGarmentsQuerySchema } from '@serendeva/types';

export class ListGarmentsQueryDto extends createZodDto(listGarmentsQuerySchema) {}
