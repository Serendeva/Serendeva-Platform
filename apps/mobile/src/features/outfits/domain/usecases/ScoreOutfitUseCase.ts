import type { OutfitCombination } from '../entities/OutfitCombination';
import type { OutfitRepository } from '../repositories/OutfitRepository';

export class ScoreOutfitUseCase {
  constructor(private readonly outfitRepository: OutfitRepository) {}

  async execute(
    userId: string,
    eventId?: string,
  ): Promise<OutfitCombination[]> {
    return this.outfitRepository.getSuggestions(userId, eventId);
  }
}
