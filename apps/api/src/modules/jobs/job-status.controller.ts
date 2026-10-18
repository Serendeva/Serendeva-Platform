import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { JobResponse, SuccessResponse } from '@serendeva/types';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { paginated } from '../../common/http/response.util';
import { JobListQueryDto } from './dto/job-list-query.dto';
import { JobsService } from './jobs.service';

/** Client-facing job status (API_DESIGN.md §10). The worker callback lives in `JobsController`. */
@ApiTags('jobs')
@ApiBearerAuth()
@Controller('jobs')
@UseGuards(JwtAuthGuard)
export class JobStatusController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  @ApiOperation({
    summary: "List the caller's jobs; ?status=active reconciles missed WebSocket events",
  })
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: JobListQueryDto,
  ): Promise<SuccessResponse<JobResponse[]>> {
    const { items, meta } = await this.jobs.list(user.id, query);
    return paginated(items, meta);
  }

  @Get(':jobId')
  @ApiOperation({ summary: "Get one of the caller's jobs (another user's job id returns 404)" })
  @ApiParam({ name: 'jobId', description: 'ProcessingJob id returned when the job was queued' })
  get(@CurrentUser() user: AuthUser, @Param('jobId') jobId: string): Promise<JobResponse> {
    return this.jobs.get(user.id, jobId);
  }
}
