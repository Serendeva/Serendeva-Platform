import { createZodDto } from 'nestjs-zod';
import { trackCatalogEventSchema, vendorAnalyticsQuerySchema } from '@serendeva/types';

export class TrackCatalogEventDto extends createZodDto(trackCatalogEventSchema) {}
export class VendorAnalyticsQueryDto extends createZodDto(vendorAnalyticsQuerySchema) {}
