import { Injectable, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import { garmentProcessResultSchema, JOB_TYPES } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import type { JobResultHandler } from '../../infrastructure/queue/job-result-handler.interface';

const CLASSIFICATION_CONFIDENCE_THRESHOLD = 0.6;

@Injectable()
export class GarmentResultHandler implements JobResultHandler, OnModuleInit {
  readonly jobType = JOB_TYPES.GARMENT_PROCESS;

  constructor(private readonly jobResults: JobResultService) {}

  onModuleInit(): void {
    this.jobResults.register(this);
  }

  async onCompleted(
    tx: Prisma.TransactionClient,
    job: { id: string; userId: string | null; entityId: string | null },
    rawResult: unknown,
  ): Promise<{ entityId: string }> {
    const garmentId = this.requireEntityId(job);
    const result = garmentProcessResultSchema.parse(rawResult);
    const trusted = result.classification.confidence >= CLASSIFICATION_CONFIDENCE_THRESHOLD;

    await tx.garment.update({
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

    if (result.detectedMeasurements) {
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
    await tx.garment.update({
      where: { id: garmentId },
      data: { status: 'FAILED', errorMessage: error.message },
    });
    return { entityId: garmentId };
  }

  // A garment:process ProcessingJob row always carries entityId (WardrobeService.createGarment
  // sets it at enqueue time) -- a null here means a data-integrity bug upstream, not a case to
  // silently tolerate. Explicit check + throw rather than a `!` non-null assertion (CODE_STANDARDS: no `!`).
  private requireEntityId(job: { id: string; entityId: string | null }): string {
    if (!job.entityId) {
      throw new Error(`ProcessingJob ${job.id} (garment:process) is missing entityId`);
    }
    return job.entityId;
  }
}
