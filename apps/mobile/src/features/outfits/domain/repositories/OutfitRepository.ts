import type {
  DailySuggestions,
  Outfit,
  SavedOutfitsPage,
} from '../entities/Outfit';

export interface OutfitRepository {
  getDailySuggestions(signal?: AbortSignal): Promise<DailySuggestions>;
  saveOutfit(outfitId: string): Promise<Outfit>;
  /** The outfits the person kept, newest first, a page at a time. */
  getSavedPage(page: number, signal?: AbortSignal): Promise<SavedOutfitsPage>;
  /** Deletes the outfit, and with it its try-on renders and wear history. */
  deleteOutfit(outfitId: string): Promise<void>;
  /** Records the outfit as worn today; asking again the same day changes nothing. */
  markWorn(outfitId: string): Promise<void>;
  /** How many outfits the person has kept. */
  countSaved(signal?: AbortSignal): Promise<number>;
}
