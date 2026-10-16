import { createZodDto } from 'nestjs-zod';
import { listCalendarEventsQuerySchema } from '@serendeva/types';

export class ListCalendarEventsQueryDto extends createZodDto(listCalendarEventsQuerySchema) {}
