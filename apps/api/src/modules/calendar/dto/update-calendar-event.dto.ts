import { createZodDto } from 'nestjs-zod';
import { updateCalendarEventSchema } from '@serendeva/types';

export class UpdateCalendarEventDto extends createZodDto(updateCalendarEventSchema) {}
