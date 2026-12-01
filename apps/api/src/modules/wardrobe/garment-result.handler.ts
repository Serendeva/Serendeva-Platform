import { Injectable, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import { garmentProcessResultSchema, JOB_TYPES } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import type { JobResultHandler } from '../../infrastructure/queue/job-result-handler.interface';
import type { ResultAssets } from '../../infrastructure/queue/result-assets.service';
import { garmentFolder } from '../../infrastructure/storage/asset-folders';

const CLASSIFICATION_CONFIDENCE_THRESHOLD = 0.6;

@Injectable()
export class GarmentResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.GARMENT_PROCESS;

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  resultAssets(
    job: { id: string; userId: string | null; entityId: string | null },
    rawResult: unknown,
  ): ResultAssets {
    const result = garmentProcessResultSchema.parse(rawResult);
    return { folder: garmentFolder(job), keys: [result.processedImageKey, result.thumbnailKey] };
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const garmentId = this.requireEntityId(job);
    const result = garmentProcessResultSchema.parse(rawResult);
    const trusted = result.classification.confidence >= CLASSIFICATION_CONFIDENCE_THRESHOLD;

    // updateMany: row may be deleted mid-flight; update() throws P2025 and rolls back the job's terminal transition.
    const { count } = await tx.garment.updateMany({
      where: { id: garmentId },
      data: {
        status: 'READY',
        processedImageKey: result.processedImageKey,
        thumbnailKey: result.thumbnailKey,
        category: trusted ? result.classification.category : null,
        style: trusted ? result.classification.style : null,
        primaryColor: result.classification.primaryColor,
        secondaryColor: result.classification.secondaryColor,
        colorPalette: result.classification.colorPalette,
        fabric: result.classification.fabric,
        tags: result.classification.tags,
        processedAt: new Date(),
      },
    });

    // count === 0: garment gone, skip too -- GarmentMetadata.garmentId FK would throw P2003.
    if (count > 0 && result.detectedMeasurements) {
      await tx.garmentMetadata.upsert({
        where: { garmentId },
        create: {
          garmentId,
          lengthCm: result.detectedMeasurements.lengthCm,
          widthCm: result.detectedMeasurements.widthCm,
          sleeveLenCm: result.detectedMeasurements.sleeveLenCm,
          sizeLabel: result.detectedMeasurements.sizeLabel,
        },
        update: {
          lengthCm: result.detectedMeasurements.lengthCm,
          widthCm: result.detectedMeasurements.widthCm,
          sleeveLenCm: result.detectedMeasurements.sleeveLenCm,
          sizeLabel: result.detectedMeasurements.sizeLabel,
        },
      });
    }

    return { entityId: garmentId };
  }

  async onFailed(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    error: { code: string; message: string; retryable: boolean },
  ): Promise<{ entityId: string }> {
    const garmentId = this.requireEntityId(job);
    // See onCompleted -- same updateMany-not-update reasoning (deleted-garment P2025).
    await tx.garment.updateMany({
      where: { id: garmentId },
      data: { status: 'FAILED', errorMessage: error.message },
    });
    return { entityId: garmentId };
  }

  // Null entityId means a data-integrity bug upstream (createGarment always sets it).
  private requireEntityId(job: { id: string; entityId: string | null }): string {
    if (!job.entityId) {
      throw new Error(`ProcessingJob ${job.id} (garment:process) is missing entityId`);
    }
    return job.entityId;
  }
}
