import type { DailySuggestions, Outfit } from '../entities/Outfit';

export interface OutfitRepository {
  getDailySuggestions(signal?: AbortSignal): Promise<DailySuggestions>;
  saveOutfit(outfitId: string): Promise<Outfit>;
  /** Records the outfit as worn today; asking again the same day changes nothing. */
  markWorn(outfitId: string): Promise<void>;
  /** How many outfits the person has kept. */
  countSaved(signal?: AbortSignal): Promise<number>;
}
