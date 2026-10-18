import { describe, expect, it } from 'vitest';
import {
  buildTryOnInput,
  canonicalJson,
  type TryOnOutfitItemSource,
  type TryOnSource,
} from '../try-on-input';

const USER = 'u_1';
const GARMENT_PROCESSED_AT = new Date('2026-09-01T08:00:00.000Z');
const ASSET_UPDATED_AT = new Date('2026-09-02T08:00:00.000Z');

function garmentItem(
  id: string,
  overrides: Partial<NonNullable<TryOnOutfitItemSource['garment']>> = {},
): TryOnOutfitItemSource {
  return {
    id,
    category: 'TOP',
    garmentId: `g_${id}`,
    catalogItemId: null,
    garment: {
      userId: USER,
      status: 'READY',
      processedImageKey: `users/${USER}/garments/g_${id}/processed.webp`,
      processedAt: GARMENT_PROCESSED_AT,
      asset3D: null,
      ...overrides,
    },
    catalogItem: null,
  };
}

function catalogItem(
  id: string,
  asset: { meshKey: string; textureKey: string | null; updatedAt: Date } | null,
  isActive = true,
) {
  return {
    id,
    category: 'OUTERWEAR',
    garmentId: null,
    catalogItemId: `c_${id}`,
    garment: null,
    catalogItem: { isActive, asset3D: asset },
  } satisfies TryOnOutfitItemSource;
}

function source(overrides: Partial<TryOnSource> = {}): TryOnSource {
  return {
    userId: USER,
    avatar: {
      id: 'a_1',
      meshKey: 'users/u_1/avatar/a_1/model.glb',
      processedAt: new Date('2026-10-01T10:00:00.000Z'),
    },
    outfit: { id: 'o_1', items: [garmentItem('1'), garmentItem('2')] },
    options: { output: 'BOTH', pose: 'FRONT_STANDING' },
    ...overrides,
  };
}

describe('buildTryOnInput - payload', () => {
  it('maps a ready garment to a contract item with null 3D keys', () => {
    const { data } = buildTryOnInput(source());
    expect(data).toMatchObject({
      avatarId: 'a_1',
      avatarMeshKey: 'users/u_1/avatar/a_1/model.glb',
      outfitId: 'o_1',
      options: { output: 'BOTH', pose: 'FRONT_STANDING' },
    });
    expect(data.items[0]).toEqual({
      outfitItemId: '1',
      garmentId: 'g_1',
      catalogItemId: null,
      category: 'TOP',
      processedImageKey: 'users/u_1/garments/g_1/processed.webp',
      meshKey: null,
      textureKey: null,
    });
  });

  it('copies 3D asset keys when the garment has them', () => {
    const items = [
      garmentItem('1', {
        asset3D: { meshKey: 'm.glb', textureKey: 't.webp', updatedAt: ASSET_UPDATED_AT },
      }),
    ];
    const { data } = buildTryOnInput(source({ outfit: { id: 'o_1', items } }));
    expect(data.items[0]).toMatchObject({ meshKey: 'm.glb', textureKey: 't.webp' });
  });

  it('keeps the caller-provided item order', () => {
    const items = [garmentItem('b'), garmentItem('a')];
    const { data } = buildTryOnInput(source({ outfit: { id: 'o_1', items } }));
    expect(data.items.map((i) => i.outfitItemId)).toEqual(['b', 'a']);
  });
});

describe('buildTryOnInput - renderability', () => {
  it.each([
    ['still processing', { status: 'PROCESSING' }],
    ['failed', { status: 'FAILED' }],
    ['uploading', { status: 'UPLOADING' }],
    ['without a processed image', { processedImageKey: null }],
    ['owned by another user', { userId: 'someone_else' }],
  ])('omits a garment that is %s', (_label, override) => {
    const items = [garmentItem('1', override), garmentItem('2')];
    const { data } = buildTryOnInput(source({ outfit: { id: 'o_1', items } }));
    expect(data.items.map((i) => i.outfitItemId)).toEqual(['2']);
  });

  it('includes a catalog item only when it has a 3D asset', () => {
    const items = [
      catalogItem('1', { meshKey: 'c.glb', textureKey: null, updatedAt: ASSET_UPDATED_AT }),
      catalogItem('2', null),
    ];
    const { data } = buildTryOnInput(source({ outfit: { id: 'o_1', items } }));
    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({
      outfitItemId: '1',
      garmentId: null,
      catalogItemId: 'c_1',
      processedImageKey: null,
      meshKey: 'c.glb',
    });
  });

  it('omits a catalog item that the vendor has deactivated', () => {
    const items = [
      catalogItem('1', { meshKey: 'c.glb', textureKey: null, updatedAt: ASSET_UPDATED_AT }, false),
    ];
    expect(buildTryOnInput(source({ outfit: { id: 'o_1', items } })).data.items).toEqual([]);
  });

  it('returns no items when nothing is renderable', () => {
    const items = [garmentItem('1', { status: 'FAILED' })];
    expect(buildTryOnInput(source({ outfit: { id: 'o_1', items } })).data.items).toEqual([]);
  });

  it('returns no items for an empty outfit', () => {
    expect(buildTryOnInput(source({ outfit: { id: 'o_1', items: [] } })).data.items).toEqual([]);
  });
});

describe('buildTryOnInput - contentHash', () => {
  const base = buildTryOnInput(source()).contentHash;

  it('is a 64-char hex sha256 and stable for identical input', () => {
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(buildTryOnInput(source()).contentHash).toBe(base);
  });

  it.each([
    [
      'avatar.processedAt',
      source({
        avatar: {
          id: 'a_1',
          meshKey: 'users/u_1/avatar/a_1/model.glb',
          processedAt: new Date('2026-10-02T00:00:00.000Z'),
        },
      }),
    ],
    [
      'avatar.processedAt null',
      source({
        avatar: { id: 'a_1', meshKey: 'users/u_1/avatar/a_1/model.glb', processedAt: null },
      }),
    ],
    [
      'avatar.meshKey',
      source({
        avatar: {
          id: 'a_1',
          meshKey: 'other.glb',
          processedAt: new Date('2026-10-01T10:00:00.000Z'),
        },
      }),
    ],
    [
      'a garment processedImageKey',
      source({
        outfit: {
          id: 'o_1',
          items: [garmentItem('1', { processedImageKey: 'new.webp' }), garmentItem('2')],
        },
      }),
    ],
    ['an item removed', source({ outfit: { id: 'o_1', items: [garmentItem('1')] } })],
    [
      'an item added',
      source({
        outfit: { id: 'o_1', items: [garmentItem('1'), garmentItem('2'), garmentItem('3')] },
      }),
    ],
    ['item order', source({ outfit: { id: 'o_1', items: [garmentItem('2'), garmentItem('1')] } })],
    [
      'a garment being reprocessed in place (same key, newer processedAt)',
      source({
        outfit: {
          id: 'o_1',
          items: [
            garmentItem('1', { processedAt: new Date('2026-09-20T08:00:00.000Z') }),
            garmentItem('2'),
          ],
        },
      }),
    ],
    ['options.output', source({ options: { output: 'PREVIEW', pose: 'FRONT_STANDING' } })],
    ['options.pose', source({ options: { output: 'BOTH', pose: 'THREE_QUARTER_STANDING' } })],
    [
      'the outfit id',
      source({ outfit: { id: 'o_2', items: [garmentItem('1'), garmentItem('2')] } }),
    ],
  ])('changes when %s changes', (_label, changed) => {
    expect(buildTryOnInput(changed).contentHash).not.toBe(base);
  });

  it('ignores a non-renderable item (it never reaches the worker)', () => {
    const items = [garmentItem('1'), garmentItem('2'), garmentItem('3', { status: 'FAILED' })];
    expect(buildTryOnInput(source({ outfit: { id: 'o_1', items } })).contentHash).toBe(base);
  });
});

describe('canonicalJson', () => {
  it('sorts object keys recursively and keeps array order', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 1], c: null } })).toBe(
      '{"a":{"c":null,"d":[3,1]},"b":1}',
    );
  });

  it('is independent of key insertion order', () => {
    expect(canonicalJson({ x: 1, y: 2 })).toBe(canonicalJson({ y: 2, x: 1 }));
  });

  it('omits undefined object values', () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
  });
});

describe('buildTryOnInput - in-place asset versions', () => {
  const withAsset = (updatedAt: Date, kind: 'garment' | 'catalog') =>
    buildTryOnInput(
      source({
        outfit: {
          id: 'o_1',
          items:
            kind === 'garment'
              ? [garmentItem('1', { asset3D: { meshKey: 'm.glb', textureKey: null, updatedAt } })]
              : [catalogItem('1', { meshKey: 'c.glb', textureKey: null, updatedAt })],
        },
      }),
    ).contentHash;

  it.each(['garment', 'catalog'] as const)(
    'a %s 3D asset replaced in place changes the hash',
    (kind) => {
      expect(withAsset(ASSET_UPDATED_AT, kind)).not.toBe(
        withAsset(new Date('2026-10-05T00:00:00.000Z'), kind),
      );
    },
  );

  it('does not put version timestamps into the worker payload', () => {
    const { data } = buildTryOnInput(source());
    expect(JSON.stringify(data)).not.toContain(GARMENT_PROCESSED_AT.toISOString());
  });
});
