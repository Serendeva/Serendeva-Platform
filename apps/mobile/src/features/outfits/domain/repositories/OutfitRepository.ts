import type { OutfitCombination } from '../entities/OutfitCombination';

export interface OutfitRepository {
  getSuggestions(
    userId: string,
    eventId?: string,
  ): Promise<OutfitCombination[]>;
  saveOutfit(outfit: OutfitCombination): Promise<void>;
}
