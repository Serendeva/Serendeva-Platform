import { describe, expect, it } from 'vitest';
import { avatarRenderTryOnDataSchema } from '../contracts';
import { TRY_ON_OUTPUT, TRY_ON_POSE, avatarTryOnRequestSchema } from '../try-on';

const item = {
  outfitItemId: 'oi_1',
  garmentId: 'g_1',
  catalogItemId: null,
  category: 'TOP',
  processedImageKey: 'users/u/garments/g_1/processed.webp',
  meshKey: null,
  textureKey: null,
};

describe('avatarTryOnRequestSchema', () => {
  it('applies the documented defaults', () => {
    expect(avatarTryOnRequestSchema.parse({ outfitId: 'o_1' })).toEqual({
      outfitId: 'o_1',
      output: 'BOTH',
      pose: 'FRONT_STANDING',
    });
  });

  it('accepts every output and pose value', () => {
    for (const output of TRY_ON_OUTPUT) {
      for (const pose of TRY_ON_POSE) {
        expect(avatarTryOnRequestSchema.safeParse({ outfitId: 'o_1', output, pose }).success).toBe(
          true,
        );
      }
    }
  });

  it.each([
    ['an empty outfitId', { outfitId: '' }],
    ['a missing outfitId', {}],
    ['an unknown pose', { outfitId: 'o_1', pose: 'SITTING' }],
    ['an unknown output', { outfitId: 'o_1', output: 'VIDEO' }],
    ['unknown keys', { outfitId: 'o_1', avatarId: 'a_1' }],
  ])('rejects %s', (_label, body) => {
    expect(avatarTryOnRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('request/contract option parity', () => {
  it('every request option value is accepted by the worker contract', () => {
    for (const output of TRY_ON_OUTPUT) {
      for (const pose of TRY_ON_POSE) {
        const parsed = avatarRenderTryOnDataSchema.safeParse({
          avatarId: 'a_1',
          avatarMeshKey: 'k',
          outfitId: 'o_1',
          items: [item],
          options: { output, pose },
        });
        expect(parsed.success, `${output}/${pose}`).toBe(true);
      }
    }
  });

  it('the worker contract rejects values outside the request option sets', () => {
    const parsed = avatarRenderTryOnDataSchema.safeParse({
      avatarId: 'a_1',
      avatarMeshKey: 'k',
      outfitId: 'o_1',
      items: [item],
      options: { output: 'VIDEO', pose: 'FRONT_STANDING' },
    });
    expect(parsed.success).toBe(false);
  });
});
