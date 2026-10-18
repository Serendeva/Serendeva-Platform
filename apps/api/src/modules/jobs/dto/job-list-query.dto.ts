import { createZodDto } from 'nestjs-zod';
import { jobListQuerySchema } from '@serendeva/types';

export class JobListQueryDto extends createZodDto(jobListQuerySchema) {}
