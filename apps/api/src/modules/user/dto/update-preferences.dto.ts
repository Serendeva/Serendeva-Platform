import { createZodDto } from 'nestjs-zod';
import { updatePreferencesSchema } from '@serendeva/types';

export class UpdatePreferencesDto extends createZodDto(updatePreferencesSchema) {}
