import { createZodDto } from 'nestjs-zod';
import { listScheduleQuerySchema } from '@serendeva/types';

export class ListScheduleQueryDto extends createZodDto(listScheduleQuerySchema) {}
