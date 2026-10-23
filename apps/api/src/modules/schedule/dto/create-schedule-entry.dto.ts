import { createZodDto } from 'nestjs-zod';
import { createScheduleEntrySchema } from '@serendeva/types';

export class CreateScheduleEntryDto extends createZodDto(createScheduleEntrySchema) {}
