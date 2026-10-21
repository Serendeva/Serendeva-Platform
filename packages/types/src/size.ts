// Size recommendation shapes. Rule-based mapping from the shopper's own measurements to a vendor's
// size chart happens inside the API; only the verdict is ever returned. Body metrics are never part
// of a response shape (SECURITY.md NFR-14), and a test keeps it that way.
import { z } from 'zod';

export const sizeRecommendationResponseSchema = z.object({
  outfitItemId: z.string(),
  recommendedSize: z.string(),
  confidence: z.number().min(0).max(1),
  fitDescription: z.string().nullable(), // "Slightly loose", "Perfect fit"
  alternativeSize: z.string().nullable(), // next best size
});
export type SizeRecommendationResponse = z.infer<typeof sizeRecommendationResponseSchema>;
