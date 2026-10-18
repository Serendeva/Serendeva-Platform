import { describe, expect, it } from 'vitest';
import { JobAlreadyActiveException } from '../../../common/exceptions/job-already-active.exception';
import { OutfitNotFoundException } from '../../outfit/exceptions/outfit.exceptions';
import { AvatarNotReadyException, OutfitNotReadyException } from '../exceptions/try-on.exceptions';

describe('try-on exceptions', () => {
  it.each([
    ['OutfitNotFoundException', new OutfitNotFoundException(), 404, 'OUTFIT_NOT_FOUND'],
    ['OutfitNotReadyException', new OutfitNotReadyException(), 409, 'OUTFIT_NOT_READY'],
    ['AvatarNotReadyException', new AvatarNotReadyException('GENERATING'), 409, 'AVATAR_NOT_READY'],
    ['JobAlreadyActiveException', new JobAlreadyActiveException(), 409, 'JOB_ALREADY_ACTIVE'],
  ])('%s carries its HTTP status and machine-readable code', (_name, error, status, code) => {
    expect(error.getStatus()).toBe(status);
    expect(error.code).toBe(code);
  });

  it('AvatarNotReadyException names the avatar state without leaking internals', () => {
    expect(new AvatarNotReadyException('FAILED').message).toContain('FAILED');
    expect(new AvatarNotReadyException(null).message).toMatch(/no 3D model/i);
  });
});
