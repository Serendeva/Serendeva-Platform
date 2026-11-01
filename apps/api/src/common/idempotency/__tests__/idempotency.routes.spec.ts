import { describe, expect, it } from 'vitest';
import { AvatarController } from '../../../modules/avatar/avatar.controller';
import { OutfitController } from '../../../modules/outfit/outfit.controller';
import { BodyMetricsController } from '../../../modules/user/body-metrics.controller';
import { WardrobeController } from '../../../modules/wardrobe/wardrobe.controller';
import { IdempotencyInterceptor } from '../idempotency.interceptor';

const interceptorsOf = (handler: unknown): unknown[] =>
  (Reflect.getMetadata('__interceptors__', handler as object) ?? []) as unknown[];

describe('routes that accept an Idempotency-Key', () => {
  it.each([
    ['POST /outfits', OutfitController.prototype.create],
    ['POST /wardrobe/garments', WardrobeController.prototype.create],
    ['POST /avatar', AvatarController.prototype.create],
    ['POST /users/me/body-metrics/detect', BodyMetricsController.prototype.detect],
  ])('%s is idempotent', (_route, handler) => {
    expect(interceptorsOf(handler)).toContain(IdempotencyInterceptor);
  });

  // Decorators apply bottom-up, and interceptors run in the order they were added: the file
  // parser must come first, or the request fingerprint is computed before any file exists.
  it.each([
    ['POST /wardrobe/garments', WardrobeController.prototype.create],
    ['POST /avatar', AvatarController.prototype.create],
    ['POST /users/me/body-metrics/detect', BodyMetricsController.prototype.detect],
  ])('%s parses uploads before the idempotency check', (_route, handler) => {
    const list = interceptorsOf(handler);
    expect(list.at(-1)).toBe(IdempotencyInterceptor);
    expect(list.length).toBeGreaterThan(1);
  });
});
