import { Module } from '@nestjs/common';
import { SentryLifecycle } from './sentry-lifecycle';

@Module({ providers: [SentryLifecycle] })
export class ObservabilityModule {}
