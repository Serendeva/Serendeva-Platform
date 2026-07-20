import type { TryOnResult } from '../entities/TryOnResult';
import type { TryOnRepository } from '../repositories/TryOnRepository';

export class GenerateTryOnUseCase {
  constructor(private readonly tryOnRepository: TryOnRepository) {}

  async execute(userId: string, garmentId: string): Promise<TryOnResult> {
    return this.tryOnRepository.generate(userId, garmentId);
  }
}
