import type { TryOnResult } from '../entities/TryOnResult';

export interface TryOnRepository {
  generate(userId: string, garmentId: string): Promise<TryOnResult>;
  getResult(id: string): Promise<TryOnResult | null>;
}
