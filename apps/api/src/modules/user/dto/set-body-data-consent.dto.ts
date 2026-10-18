import { createZodDto } from 'nestjs-zod';
import { setBodyDataConsentSchema } from '@serendeva/types';

export class SetBodyDataConsentDto extends createZodDto(setBodyDataConsentSchema) {}
