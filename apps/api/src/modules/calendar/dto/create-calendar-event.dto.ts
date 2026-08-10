import { createZodDto } from 'nestjs-zod';
import { createCalendarEventSchema } from '@serendeva/types';

export class CreateCalendarEventDto extends createZodDto(createCalendarEventSchema) {}
