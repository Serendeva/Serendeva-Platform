import { createZodDto } from 'nestjs-zod';
import { calendarEventFilterSchema } from '@serendeva/types';

export class ListCalendarEventsQueryDto extends createZodDto(calendarEventFilterSchema) {}
