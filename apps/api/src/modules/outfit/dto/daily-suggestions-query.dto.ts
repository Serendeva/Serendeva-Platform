import { createZodDto } from 'nestjs-zod';
import { dailySuggestionsQuerySchema } from '@serendeva/types';

export class DailySuggestionsQueryDto extends createZodDto(dailySuggestionsQuerySchema) {}
