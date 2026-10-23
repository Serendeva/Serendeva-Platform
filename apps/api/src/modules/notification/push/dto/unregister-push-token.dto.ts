import { createZodDto } from 'nestjs-zod';
import { unregisterPushTokenSchema } from '@serendeva/types';

export class UnregisterPushTokenDto extends createZodDto(unregisterPushTokenSchema) {}
