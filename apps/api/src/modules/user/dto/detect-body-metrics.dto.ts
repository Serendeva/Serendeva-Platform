import { createZodDto } from 'nestjs-zod';
import { detectBodyMetricsSchema } from '@serendeva/types';

export class DetectBodyMetricsDto extends createZodDto(detectBodyMetricsSchema) {}
