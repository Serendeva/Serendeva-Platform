import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** The plausible range for an adult's stated height, in centimetres. Wide on purpose: it only stops typos. */
export const AVATAR_HEIGHT_MIN_CM = 50;
export const AVATAR_HEIGHT_MAX_CM = 250;

/**
 * The text fields of `POST /avatar` (the photos are files). `heightCm` arrives as a multipart string, so it
 * is read as a number; an empty string counts as "not sent". A request with no text fields at all has no
 * body, which is fine. Other fields are ignored, as they were before this one existed.
 */
export const avatarCreateSchema = z.preprocess(
  (body) => body ?? {},
  z.object({
    heightCm: z.preprocess(
      (value) => (value === '' || value === undefined ? undefined : value),
      z.coerce.number().finite().min(AVATAR_HEIGHT_MIN_CM).max(AVATAR_HEIGHT_MAX_CM).optional(),
    ),
  }),
);

export class AvatarCreateDto extends createZodDto(avatarCreateSchema) {}
