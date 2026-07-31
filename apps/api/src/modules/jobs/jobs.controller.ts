import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { resultEnvelopeSchema } from '@serendeva/types';
import { JobResultService } from '../../infrastructure/queue/job-result.service';
import { InternalCallbackGuard } from './internal-callback.guard';

class ResultEnvelopeDto extends createZodDto(resultEnvelopeSchema) {}

/** Internal-only worker callback (CONTRACTS_AND_EVENTS.md §4.1/§4.4) -- outside /api/v1. */
@ApiTags('internal')
@Controller('internal/jobs')
export class JobsController {
  constructor(private readonly jobResults: JobResultService) {}

  @Post(':jobId/callback')
  @HttpCode(HttpStatus.OK)
  @UseGuards(InternalCallbackGuard)
  @ApiOperation({ summary: 'Worker result callback (signed, internal service-to-service only)' })
  async callback(@Body() envelope: ResultEnvelopeDto): Promise<{ success: true }> {
    await this.jobResults.handle(envelope);
    return { success: true };
  }
}
