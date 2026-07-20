import type { OutfitCombination } from '../../domain/entities/OutfitCombination';
import type { OutfitRepository } from '../../domain/repositories/OutfitRepository';

export class OutfitRepositoryImpl implements OutfitRepository {
  async getSuggestions(
    _userId: string,
    _eventId?: string,
  ): Promise<OutfitCombination[]> {
    return [];
  }

  async saveOutfit(_outfit: OutfitCombination): Promise<void> {}
}
