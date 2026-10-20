import { createZodDto } from 'nestjs-zod';
import { wearOutfitSchema } from '@serendeva/types';

/** The body is optional: with none sent (`req.body` is undefined) the input is simply empty. */
export class WearOutfitDto extends createZodDto(wearOutfitSchema.default({})) {}
