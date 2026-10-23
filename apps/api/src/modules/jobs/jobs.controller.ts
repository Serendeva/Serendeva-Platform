import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController, ApiOperation, ApiParam } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { resultEnvelopeSchema } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import { InternalCallbackGuard } from './guards/internal-callback.guard';

export class ResultEnvelopeDto extends createZodDto(resultEnvelopeSchema) {}

/**
 * Internal-only worker callback (CONTRACTS_AND_EVENTS.md §4.1/§4.4) -- outside /api/v1. Kept out of the
 * public OpenAPI document (SECURITY.md §6.2); its contract is docs/API_REFERENCE.md §9.
 */
@ApiExcludeController()
@Controller('internal/jobs')
export class JobsController {
  constructor(private readonly jobResults: JobResultService) {}

  @Post(':jobId/callback')
  @HttpCode(HttpStatus.OK)
  @UseGuards(InternalCallbackGuard)
  @ApiOperation({ summary: 'Worker result callback (signed, internal service-to-service only)' })
  @ApiParam({ name: 'jobId', description: 'ProcessingJob id, must match the envelope jobId' })
  async callback(
    @Param('jobId') jobId: string,
    @Body() envelope: ResultEnvelopeDto,
  ): Promise<{ success: true }> {
    // Path and body must agree on which job this result belongs to. The
    // InternalCallbackGuard has already verified the HMAC signature over the
    // full body by this point, so this check only guards against a caller
    // (or misconfigured worker) hitting the wrong URL with a mismatched body
    // -- not against tampering, which the signature already covers. This is
    // an internal-only route outside API_DESIGN.md's client-facing error
    // registry, so a plain BadRequestException (no registry code) is enough.
    if (jobId !== envelope.jobId) {
      throw new BadRequestException(
        `Callback path jobId (${jobId}) does not match envelope jobId (${envelope.jobId}).`,
      );
    }
    await this.jobResults.handle(envelope);
    return { success: true };
  }
}
