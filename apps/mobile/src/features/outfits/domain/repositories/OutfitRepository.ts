import type {
  DailySuggestions,
  Outfit,
  SavedOutfitsPage,
  SuggestionRunState,
} from '../entities/Outfit';

export interface OutfitRepository {
  getDailySuggestions(signal?: AbortSignal): Promise<DailySuggestions>;
  /** Suggestions for one calendar event: ready, or still being made. */
  getEventSuggestions(
    calendarEventId: string,
    signal?: AbortSignal,
  ): Promise<DailySuggestions>;
  /** How a suggestion run is going, read without asking for suggestions (which can start a run). */
  getSuggestionRunState(
    jobId: string,
    signal?: AbortSignal,
  ): Promise<SuggestionRunState>;
  saveOutfit(outfitId: string): Promise<Outfit>;
  getOutfit(outfitId: string, signal?: AbortSignal): Promise<Outfit>;
  /** The outfits the person kept, newest first, a page at a time. */
  getSavedPage(page: number, signal?: AbortSignal): Promise<SavedOutfitsPage>;
  /** Keeps a new outfit made of these wardrobe garments; the name is optional. */
  createOutfit(garmentIds: readonly string[], name?: string): Promise<Outfit>;
  /**
   * A kept outfit made of exactly these garments, if one is among the newest hundred, so saving
   * the same look twice does not make two.
   */
  findSavedWithGarments(
    garmentIds: readonly string[],
    signal?: AbortSignal,
  ): Promise<Outfit | null>;
  /** Deletes the outfit, and with it its try-on renders and wear history. */
  deleteOutfit(outfitId: string): Promise<void>;
  /** Records the outfit as worn today; asking again the same day changes nothing. */
  markWorn(outfitId: string): Promise<void>;
  /** How many outfits the person has kept. */
  countSaved(signal?: AbortSignal): Promise<number>;
}
