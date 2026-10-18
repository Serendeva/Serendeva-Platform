import { createZodDto } from 'nestjs-zod';
import { outfitListQuerySchema } from '@serendeva/types';

export class OutfitListQueryDto extends createZodDto(outfitListQuerySchema) {}
