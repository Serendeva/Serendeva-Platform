import { describe, expect, it } from 'vitest';
import { JobAlreadyActiveException } from '../../../common/exceptions/job-already-active.exception';
import { OutfitNotFoundException } from '../../outfit/exceptions/outfit.exceptions';
import {
  AvatarNotReadyException,
  OutfitNotReadyException,
  TryOnUnavailableException,
} from '../exceptions/try-on.exceptions';

describe('try-on exceptions', () => {
  it.each([
    ['OutfitNotFoundException', new OutfitNotFoundException(), 404, 'OUTFIT_NOT_FOUND'],
    ['OutfitNotReadyException', new OutfitNotReadyException(), 409, 'OUTFIT_NOT_READY'],
    ['AvatarNotReadyException', new AvatarNotReadyException('GENERATING'), 409, 'AVATAR_NOT_READY'],
    ['JobAlreadyActiveException', new JobAlreadyActiveException(), 409, 'JOB_ALREADY_ACTIVE'],
    ['TryOnUnavailableException', new TryOnUnavailableException(), 503, 'TRY_ON_UNAVAILABLE'],
  ])('%s carries its HTTP status and machine-readable code', (_name, error, status, code) => {
    expect(error.getStatus()).toBe(status);
    expect(error.code).toBe(code);
  });

  it('AvatarNotReadyException names the avatar state without leaking internals', () => {
    expect(new AvatarNotReadyException('FAILED').message).toContain('FAILED');
    expect(new AvatarNotReadyException(null).message).toMatch(/no 3D model/i);
  });
});
