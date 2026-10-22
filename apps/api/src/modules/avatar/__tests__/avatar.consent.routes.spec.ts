import { describe, expect, it } from 'vitest';
import { BodyDataConsentGuard } from '../../user/guards/body-data-consent.guard';
import { AvatarController } from '../avatar.controller';

const guardsOf = (handler: unknown): unknown[] =>
  (Reflect.getMetadata('__guards__', handler as object) ?? []) as unknown[];

describe('avatar routes that touch body data', () => {
  it('POST /avatar (photos, or saved body metrics) needs body-data consent', () => {
    expect(guardsOf(AvatarController.prototype.create)).toContain(BodyDataConsentGuard);
  });

  it.each([
    ['GET /avatar', AvatarController.prototype.get],
    ['DELETE /avatar', AvatarController.prototype.remove],
    ['POST /avatar/try-on', AvatarController.prototype.requestTryOn],
  ])('%s does not (it only touches the finished model, and deleting must always work)', (_r, h) => {
    expect(guardsOf(h)).not.toContain(BodyDataConsentGuard);
  });
});
