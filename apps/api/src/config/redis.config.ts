import { registerAs } from '@nestjs/config';

export const redisConfig = registerAs('redis', () => ({
  url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  // The BullMQ key prefix ("bull" when unset). Several API processes sharing one Redis must not share
  // queues: the e2e files each get their own, so a stub worker in one cannot take another's jobs. A
  // worker (serendeva-ai) must be given the same prefix to see this API's jobs.
  queuePrefix: process.env.QUEUE_PREFIX || undefined,
}));
