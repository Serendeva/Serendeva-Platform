import type { DailySuggestions, Outfit } from '../entities/Outfit';

export interface OutfitRepository {
  getDailySuggestions(signal?: AbortSignal): Promise<DailySuggestions>;
  saveOutfit(outfitId: string): Promise<Outfit>;
}
