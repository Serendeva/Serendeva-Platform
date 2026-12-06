import { createZodDto } from 'nestjs-zod';
import { eventSuggestionsBodySchema } from '@serendeva/types';

export class EventSuggestionsBodyDto extends createZodDto(eventSuggestionsBodySchema) {}
