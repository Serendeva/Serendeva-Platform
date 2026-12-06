import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { StorageService, S3_CLIENT, requireConfig } from './storage.service';
import { WorkerStorageService } from './worker-storage.service';

@Global()
@Module({
  providers: [
    StorageService,
    WorkerStorageService,
    {
      provide: S3_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): S3Client =>
        new S3Client({
          region: 'auto',
          endpoint: requireConfig(config, 'storage.endpoint'),
          credentials: {
            accessKeyId: requireConfig(config, 'storage.accessKeyId'),
            secretAccessKey: requireConfig(config, 'storage.secretAccessKey'),
          },
          forcePathStyle: true,
          // Since SDK v3.729 every request carries a CRC32 checksum by default. R2 documents
          // `WHEN_REQUIRED` for its S3 API, and the local rig's S3 server stalls without it.
          requestChecksumCalculation: 'WHEN_REQUIRED',
          responseChecksumValidation: 'WHEN_REQUIRED',
        }),
    },
  ],
  exports: [StorageService, WorkerStorageService],
})
export class StorageModule {}
