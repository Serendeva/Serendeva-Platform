import { createZodDto } from 'nestjs-zod';
import { registerVendorSchema } from '@serendeva/types';

export class RegisterVendorDto extends createZodDto(registerVendorSchema) {}
