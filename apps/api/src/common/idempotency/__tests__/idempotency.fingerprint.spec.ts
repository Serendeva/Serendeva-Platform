import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  collectUploadedFiles,
  fingerprintRequest,
  parseIdempotencyKey,
} from '../idempotency.fingerprint';

const up = (field: string, data: string): { field: string; buffer: Buffer } => ({
  field,
  buffer: Buffer.from(data),
});
const base = {
  method: 'POST',
  url: '/api/v1/outfits',
  body: { a: 1, b: 2 },
  files: [] as { field: string; buffer: Buffer }[],
};

describe('canonicalJson', () => {
  it('sorts object keys at every depth and keeps array order', () => {
    expect(canonicalJson({ b: [2, 1], a: { d: 1, c: 2 } })).toBe('{"a":{"c":2,"d":1},"b":[2,1]}');
  });

  it('treats an absent body as null', () => {
    expect(canonicalJson(undefined)).toBe('null');
  });
});

describe('fingerprintRequest', () => {
  it('ignores the order of body keys', () => {
    expect(fingerprintRequest({ ...base, body: { b: 2, a: 1 } })).toBe(fingerprintRequest(base));
  });

  it.each([
    ['body value', { ...base, body: { a: 1, b: 3 } }],
    ['url', { ...base, url: '/api/v1/outfits?x=1' }],
    ['method', { ...base, method: 'PUT' }],
    ['file bytes', { ...base, files: [up('image', 'photo')] }],
    ['file field name', { ...base, files: [up('frontPhoto', 'photo')] }],
  ])('changes when the %s changes', (_name, other) => {
    expect(fingerprintRequest(other)).not.toBe(fingerprintRequest(base));
  });

  it('tells apart two files swapped in order', () => {
    const one = fingerprintRequest({ ...base, files: [up('f', 'a'), up('f', 'b')] });
    const two = fingerprintRequest({ ...base, files: [up('f', 'b'), up('f', 'a')] });
    expect(one).not.toBe(two);
  });

  it('does not let file bytes masquerade as a body value', () => {
    const viaFile = fingerprintRequest({ ...base, body: {}, files: [up('files', 'x')] });
    const viaBody = fingerprintRequest({ ...base, body: { files: 'x' }, files: [] });
    expect(viaFile).not.toBe(viaBody);
  });
});

describe('collectUploadedFiles', () => {
  it('returns nothing without uploads', () => {
    expect(collectUploadedFiles({})).toEqual([]);
  });

  it('reads a single file', () => {
    expect(
      collectUploadedFiles({ file: { fieldname: 'image', buffer: Buffer.from('a') } }),
    ).toEqual([up('image', 'a')]);
  });

  it('reads an array of files', () => {
    const files = [
      { fieldname: 'x', buffer: Buffer.from('a') },
      { fieldname: 'y', buffer: Buffer.from('b') },
    ];
    expect(collectUploadedFiles({ files })).toEqual([up('x', 'a'), up('y', 'b')]);
  });

  it('reads a field map in a stable field order whatever the insertion order', () => {
    const files = {
      sidePhoto: [{ fieldname: 'sidePhoto', buffer: Buffer.from('side') }],
      frontPhoto: [{ fieldname: 'frontPhoto', buffer: Buffer.from('front') }],
    };
    expect(collectUploadedFiles({ files })).toEqual([
      up('frontPhoto', 'front'),
      up('sidePhoto', 'side'),
    ]);
  });
});

describe('parseIdempotencyKey', () => {
  it('returns undefined when the header is absent', () => {
    expect(parseIdempotencyKey(undefined)).toBeUndefined();
  });

  it('accepts a UUID and the allowed punctuation', () => {
    const uuid = '9d2f6c1e-3b7a-4f10-8c55-0a1b2c3d4e5f';
    expect(parseIdempotencyKey(uuid)).toBe(uuid);
    expect(parseIdempotencyKey('abc_DEF.12:34-xy')).toBe('abc_DEF.12:34-xy');
  });

  it.each([
    ['too short', 'short'],
    ['too long', 'a'.repeat(129)],
    ['space', 'has space here'],
    ['symbol', 'bad!key!bad!'],
    ['empty', ''],
    ['repeated header', ['aaaaaaaa', 'bbbbbbbb']],
  ])('rejects a key that is %s', (_name, value) => {
    expect(() => parseIdempotencyKey(value)).toThrow(BadRequestException);
  });

  it('accepts exactly 8 and exactly 128 characters', () => {
    expect(parseIdempotencyKey('a'.repeat(8))).toBe('a'.repeat(8));
    expect(parseIdempotencyKey('a'.repeat(128))).toBe('a'.repeat(128));
  });
});
