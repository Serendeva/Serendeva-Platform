import { describe, expect, it } from 'vitest';
import { parseUserObjectKey } from '../user-object-key';

describe('parseUserObjectKey', () => {
  it.each([
    [
      'users/u1/garments/g1/original.jpg',
      { key: 'users/u1/garments/g1/original.jpg', userId: 'u1', kind: 'garment', entityId: 'g1' },
    ],
    [
      'users/u1/garments/g1/model.glb',
      { key: 'users/u1/garments/g1/model.glb', userId: 'u1', kind: 'garment', entityId: 'g1' },
    ],
    [
      'users/u1/avatar/a1/thumb.webp',
      { key: 'users/u1/avatar/a1/thumb.webp', userId: 'u1', kind: 'avatar', entityId: 'a1' },
    ],
    [
      'users/u1/outfits/o1/preview.webp',
      { key: 'users/u1/outfits/o1/preview.webp', userId: 'u1', kind: 'outfit', entityId: 'o1' },
    ],
    [
      'users/u1/outfits/o1/try-on/j1/scene.glb',
      {
        key: 'users/u1/outfits/o1/try-on/j1/scene.glb',
        userId: 'u1',
        kind: 'try-on',
        entityId: 'o1',
        jobId: 'j1',
      },
    ],
  ])('reads the owner and entity out of %s', (key, expected) => {
    expect(parseUserObjectKey(key)).toEqual(expected);
  });

  it.each([
    'users/u1/',
    'users/u1/garments/g1/',
    'users/u1/garments/g1/deep/er/file.png',
    'users/u1/garments/g1/../g2/original.jpg',
    'users/u1/wishlist/x/file.png',
    'users/u1/outfits/o1/try-on/j1/',
    'users/u1/outfits/o1/try-on/j1/a/b.png',
    'users/u 1/garments/g1/original.jpg',
    'users//garments/g1/original.jpg',
    'vendors/v1/catalog/c1/x.png',
    'tmp/body-photos/u1/j1/front.jpg',
  ])('does not recognise %s (so it is never deleted)', (key) => {
    expect(parseUserObjectKey(key)).toBeNull();
  });
});
