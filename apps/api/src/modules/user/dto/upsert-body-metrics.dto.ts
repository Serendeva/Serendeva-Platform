import { createZodDto } from 'nestjs-zod';
import { upsertBodyMetricsSchema } from '@serendeva/types';

export class UpsertBodyMetricsDto extends createZodDto(upsertBodyMetricsSchema) {}
