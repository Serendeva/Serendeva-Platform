import { Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { appConfig } from './app.config';
import { databaseConfig } from './database.config';
import { emailConfig } from './email.config';
import { privacyConfig } from './privacy.config';
import { googleConfig } from './google.config';
import { jwtConfig } from './jwt.config';
import { platformConfig } from './platform.config';
import { pushConfig } from './push.config';
import { tryOnConfig } from './try-on.config';
import { redisConfig } from './redis.config';
import { sentryConfig } from './sentry.config';
import { storageConfig } from './storage.config';
import { throttleConfig } from './throttle.config';

@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [
        appConfig,
        databaseConfig,
        redisConfig,
        storageConfig,
        jwtConfig,
        googleConfig,
        emailConfig,
        privacyConfig,
        throttleConfig,
        platformConfig,
        pushConfig,
        tryOnConfig,
        sentryConfig,
      ],
    }),
  ],
})
export class ConfigModule {}
