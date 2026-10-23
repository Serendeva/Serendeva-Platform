import { createZodDto } from 'nestjs-zod';
import { registerPushTokenSchema } from '@serendeva/types';

export class RegisterPushTokenDto extends createZodDto(registerPushTokenSchema) {}
