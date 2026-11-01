import { Module } from '@nestjs/common';
import { DataExportAssembler } from './data-export.assembler';
import { DataExportController } from './data-export.controller';
import { DataExportService } from './data-export.service';

/**
 * "Download my data" (DATA_LIFECYCLE.md §4). The request side lives here; the file is built by the
 * `user:export` job of the platform queue, which imports `DataExportAssembler` from this module.
 */
@Module({
  controllers: [DataExportController],
  providers: [DataExportService, DataExportAssembler],
  exports: [DataExportAssembler],
})
export class DataExportModule {}
