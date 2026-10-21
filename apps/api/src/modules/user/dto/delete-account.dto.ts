import { createZodDto } from 'nestjs-zod';
import { deleteAccountSchema } from '@serendeva/types';

export class DeleteAccountDto extends createZodDto(deleteAccountSchema) {}
