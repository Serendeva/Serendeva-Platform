import { createZodDto } from 'nestjs-zod';
import { createGarmentSchema } from '@serendeva/types';

export class CreateGarmentDto extends createZodDto(createGarmentSchema) {}
