import type { OutfitResponse } from '@serendeva/types';
import { isApiError } from '../../../../core/api/errors';
import type {
  DailySuggestions,
  Outfit,
  SavedOutfitsPage,
  SuggestionRunState,
} from '../../domain/entities/Outfit';
import type { OutfitRepository } from '../../domain/repositories/OutfitRepository';
import {
  LOOKUP_PAGE_SIZE,
  type DailyAnswer,
  type OutfitRemoteDataSource,
} from '../datasources/OutfitRemoteDataSource';

/** The 200 answer is a list; the 202 answer is an object, which is never one. */
function isOutfitList(
  answer: DailyAnswer,
): answer is readonly OutfitResponse[] {
  return Array.isArray(answer);
}

function toSuggestions(answer: DailyAnswer): DailySuggestions {
  if (isOutfitList(answer)) {
    return { status: 'ready', outfits: answer.map(toOutfit) };
  }
  return { status: 'generating', jobId: answer.jobId };
}

function toOutfit(response: OutfitResponse): Outfit {
  return {
    id: response.id,
    name: response.name,
    occasion: response.occasion,
    matchScore: response.matchScore,
    isSaved: response.isSaved,
    reasoning: response.reasoning ?? null,
    pieces: response.items.map(item => ({
      id: item.id,
      garmentId: item.garment?.id ?? null,
      name: item.garment?.name ?? null,
      thumbnailUrl:
        item.garment?.thumbnailUrl ?? item.garment?.processedImageUrl ?? null,
    })),
  };
}

export class OutfitRepositoryImpl implements OutfitRepository {
  constructor(private readonly remote: OutfitRemoteDataSource) {}

  async getDailySuggestions(signal?: AbortSignal): Promise<DailySuggestions> {
    return toSuggestions(await this.remote.dailySuggestions(signal));
  }

  async getEventSuggestions(
    calendarEventId: string,
    signal?: AbortSignal,
  ): Promise<DailySuggestions> {
    return toSuggestions(
      await this.remote.eventSuggestions(calendarEventId, signal),
    );
  }

  async getSuggestionRunState(
    jobId: string,
    signal?: AbortSignal,
  ): Promise<SuggestionRunState> {
    try {
      const job = await this.remote.job(jobId, signal);
      if (job.status === 'COMPLETED') return 'completed';
      if (job.status === 'FAILED') return 'failed';
      return 'active';
    } catch (error) {
      if (isApiError(error, 'JOB_NOT_FOUND')) return 'gone';
      throw error;
    }
  }

  async saveOutfit(outfitId: string): Promise<Outfit> {
    return toOutfit(await this.remote.save(outfitId));
  }

  async getOutfit(outfitId: string, signal?: AbortSignal): Promise<Outfit> {
    return toOutfit(await this.remote.get(outfitId, signal));
  }

  async getSavedPage(
    page: number,
    signal?: AbortSignal,
  ): Promise<SavedOutfitsPage> {
    const { items, pagination } = await this.remote.savedPage(page, signal);
    return {
      outfits: items.map(toOutfit),
      nextPage:
        pagination && pagination.page < pagination.totalPages
          ? pagination.page + 1
          : null,
    };
  }

  async createOutfit(
    garmentIds: readonly string[],
    name?: string,
  ): Promise<Outfit> {
    return toOutfit(await this.remote.create(garmentIds, name));
  }

  async findSavedWithGarments(
    garmentIds: readonly string[],
    signal?: AbortSignal,
  ): Promise<Outfit | null> {
    const wanted = new Set(garmentIds);
    const { items } = await this.remote.savedPage(1, signal, LOOKUP_PAGE_SIZE);
    const match = items.find(outfit => {
      const ids = outfit.items.map(item => item.garment?.id ?? null);
      return (
        ids.length === wanted.size &&
        ids.every(id => id !== null && wanted.has(id))
      );
    });
    return match ? toOutfit(match) : null;
  }

  deleteOutfit(outfitId: string): Promise<void> {
    return this.remote.remove(outfitId);
  }

  async markWorn(outfitId: string): Promise<void> {
    await this.remote.wear(outfitId);
  }

  countSaved(signal?: AbortSignal): Promise<number> {
    return this.remote.savedCount(signal);
  }
}
