import type {
  Garment,
  GarmentFilter,
  NewGarment,
  WardrobeStats,
} from '../types';
import { mockWardrobe } from './wardrobe.mock';

/**
 * What the wardrobe hooks and screens are written against. In this phase (UI only) it is
 * backed by the in-memory mock; wiring to the backend means implementing these same five
 * methods over HTTP here, without touching a hook or a screen:
 *
 *   list        GET   /wardrobe/garments?category=&isFavorite=   (paginated)
 *   get         GET   /wardrobe/garments/:id
 *   stats       GET   /wardrobe/stats
 *   create      POST  /wardrobe/garments                          (multipart, with the photo)
 *   setFavorite PATCH /wardrobe/garments/:id
 */
export interface WardrobeApi {
  list(filter?: GarmentFilter): Promise<Garment[]>;
  get(id: string): Promise<Garment>;
  stats(): Promise<WardrobeStats>;
  create(input: NewGarment): Promise<Garment>;
  setFavorite(id: string, isFavorite: boolean): Promise<Garment>;
}

export const wardrobeApi: WardrobeApi = mockWardrobe;
