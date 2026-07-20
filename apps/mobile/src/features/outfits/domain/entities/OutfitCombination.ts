export interface OutfitCombination {
  readonly id: string;
  readonly name?: string;
  readonly matchScore: number;
  readonly items: OutfitItem[];
}

export interface OutfitItem {
  readonly garmentId?: string;
  readonly catalogItemId?: string;
  readonly category: string;
}
