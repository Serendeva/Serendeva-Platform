import { createZodDto } from 'nestjs-zod';
import { updateProfileSchema } from '@serendeva/types';

export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}
