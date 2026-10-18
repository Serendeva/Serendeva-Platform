import { describe, expect, it } from 'vitest';
import { keysInsideTryOnFolder, tryOnJobFolder } from '../try-on-keys';

const folder = tryOnJobFolder('u_1', 'o_1', 'job_1');

describe('tryOnJobFolder', () => {
  it('matches the documented R2 scheme (CONTRACTS_AND_EVENTS.md §6)', () => {
    expect(folder).toBe('users/u_1/outfits/o_1/try-on/job_1/');
  });
});

describe('keysInsideTryOnFolder', () => {
  it('accepts keys inside the folder and allows null keys', () => {
    expect(
      keysInsideTryOnFolder(folder, [`${folder}preview.webp`, null, `${folder}scene.glb`]),
    ).toBe(true);
  });

  it('accepts an all-null list (nothing to sign)', () => {
    expect(keysInsideTryOnFolder(folder, [null, null])).toBe(true);
  });

  it.each([
    ['another user', 'users/u_2/outfits/o_1/try-on/job_1/preview.webp'],
    ['another outfit', 'users/u_1/outfits/o_2/try-on/job_1/preview.webp'],
    ['another job', 'users/u_1/outfits/o_1/try-on/job_2/preview.webp'],
    ['a prefix lookalike (job_10 vs job_1)', 'users/u_1/outfits/o_1/try-on/job_10/preview.webp'],
    ['a traversal', `${folder}../job_2/preview.webp`],
    ['an absolute URL', 'https://evil.example/preview.webp'],
    ['an empty string', ''],
  ])('rejects %s', (_label, key) => {
    expect(keysInsideTryOnFolder(folder, [key])).toBe(false);
  });

  it('rejects the whole list if any single key is outside', () => {
    expect(keysInsideTryOnFolder(folder, [`${folder}preview.webp`, 'users/u_2/x/scene.glb'])).toBe(
      false,
    );
  });
});
