import { Global, Module } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service';

/** Global so any module's controllers can use `@Idempotent()` without importing anything. */
@Global()
@Module({
  providers: [IdempotencyService],
  exports: [IdempotencyService],
})
export class IdempotencyModule {}
