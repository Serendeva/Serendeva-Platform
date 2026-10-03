import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/**
 * Query string Google appends when redirecting back from the consent screen. Not `.strict()`:
 * Google also sends `scope`, `authuser`, `prompt`, ... which are simply dropped.
 */
const googleCallbackQuerySchema = z.object({
  code: z.string().max(2048).optional(),
  state: z.string().max(2048).optional(),
  error: z.string().max(200).optional(),
});

export class GoogleCallbackQueryDto extends createZodDto(googleCallbackQuerySchema) {}
