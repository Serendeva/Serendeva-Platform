import { describe, expect, it } from 'vitest';
import {
  GarmentNotReadyException,
  OutfitLimitExceededException,
  OutfitNotFoundException,
} from '../exceptions/outfit.exceptions';

describe('outfit exceptions', () => {
  it.each([
    ['OutfitNotFoundException', new OutfitNotFoundException(), 404, 'OUTFIT_NOT_FOUND'],
    ['GarmentNotReadyException', new GarmentNotReadyException(), 409, 'GARMENT_NOT_READY'],
    [
      'OutfitLimitExceededException',
      new OutfitLimitExceededException(),
      400,
      'OUTFIT_LIMIT_EXCEEDED',
    ],
  ])('%s carries its status and machine-readable code', (_name, error, status, code) => {
    expect(error.getStatus()).toBe(status);
    expect(error.code).toBe(code);
  });

  it('names the outfit limit in the message', () => {
    expect(new OutfitLimitExceededException().message).toContain('500');
  });
});
