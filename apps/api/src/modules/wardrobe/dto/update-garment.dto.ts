import { createZodDto } from 'nestjs-zod';
import { updateGarmentSchema } from '@serendeva/types';

export class UpdateGarmentDto extends createZodDto(updateGarmentSchema) {}
