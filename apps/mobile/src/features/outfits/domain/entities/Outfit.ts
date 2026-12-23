/** One garment in an outfit. `thumbnailUrl` is a signed URL that expires, so it is never stored. */
export interface OutfitPiece {
  readonly id: string;
  /** The wardrobe garment this piece is; null for a vendor catalog item. */
  readonly garmentId: string | null;
  /** Null for a piece with no garment of ours (a vendor catalog item). */
  readonly name: string | null;
  readonly thumbnailUrl: string | null;
}

export interface Outfit {
  readonly id: string;
  readonly name: string | null;
  /** The API's occasion code, e.g. `WORK`; null when the outfit has none. */
  readonly occasion: string | null;
  /** 0 to 100, or null when the AI gave none. */
  readonly matchScore: number | null;
  readonly isSaved: boolean;
  /** Why the AI picked it; null for outfits that were not suggested. */
  readonly reasoning: string | null;
  readonly pieces: readonly OutfitPiece[];
}

/** One page of the outfits the person kept; `nextPage` is null on the last. */
export interface SavedOutfitsPage {
  readonly outfits: readonly Outfit[];
  readonly nextPage: number | null;
}

/** Suggestions (today's, or an event's) are either ready, or still being made by the AI worker. */
export type DailySuggestions =
  | { readonly status: 'ready'; readonly outfits: readonly Outfit[] }
  | { readonly status: 'generating'; readonly jobId: string };

/** An event's suggestions: as above, or the run making them failed (asking again starts another). */
export type EventSuggestions = DailySuggestions | { readonly status: 'failed' };

/** How a suggestion run is going: still being made, finished, failed, or no longer known. */
export type SuggestionRunState = 'active' | 'completed' | 'failed' | 'gone';
