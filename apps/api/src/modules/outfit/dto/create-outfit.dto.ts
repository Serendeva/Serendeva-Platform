import { createZodDto } from 'nestjs-zod';
import { createOutfitSchema } from '@serendeva/types';

export class CreateOutfitDto extends createZodDto(createOutfitSchema) {}
