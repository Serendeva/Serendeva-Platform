import type { TryOnResult } from '../../domain/entities/TryOnResult';
import type { TryOnRepository } from '../../domain/repositories/TryOnRepository';

export class TryOnRepositoryImpl implements TryOnRepository {
  async generate(_userId: string, _garmentId: string): Promise<TryOnResult> {
    return { id: '', garmentId: _garmentId, status: 'processing' };
  }

  async getResult(_id: string): Promise<TryOnResult | null> {
    return null;
  }
}
