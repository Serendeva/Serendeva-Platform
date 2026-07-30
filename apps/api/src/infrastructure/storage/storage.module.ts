import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { StorageService, S3_CLIENT } from './storage.service';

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
          endpoint: config.getOrThrow<string>('storage.endpoint'),
          credentials: {
            accessKeyId: config.getOrThrow<string>('storage.accessKeyId'),
            secretAccessKey: config.getOrThrow<string>('storage.secretAccessKey'),
          },
          forcePathStyle: true,
        }),
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
