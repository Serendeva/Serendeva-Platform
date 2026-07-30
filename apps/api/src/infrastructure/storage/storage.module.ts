import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { StorageService, S3_CLIENT, requireConfig } from './storage.service';

@Global()
@Module({
  providers: [
    StorageService,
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
        }),
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
