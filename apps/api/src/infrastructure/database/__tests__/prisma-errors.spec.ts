import { Prisma } from '@serendeva/database';
import { describe, expect, it } from 'vitest';
import { isForeignKeyViolation, isSerializationFailure, isUniqueViolation } from '../prisma-errors';

function driverAdapterError(cause: Record<string, unknown>): Error {
  const err = new Error('driver adapter failure');
  err.name = 'DriverAdapterError';
  Object.assign(err, { cause });
  return err;
}

describe('isSerializationFailure', () => {
  it("recognises Prisma's own write-conflict code (P2034)", () => {
    const err = new Prisma.PrismaClientKnownRequestError('conflict', {
      code: 'P2034',
      clientVersion: 'test',
    });
    expect(isSerializationFailure(err)).toBe(true);
  });

  it('recognises the pg driver adapter surfacing a serialization failure at commit time', () => {
    const err = driverAdapterError({
      kind: 'TransactionWriteConflict',
      originalCode: '40001',
      originalMessage:
        'could not serialize access due to read/write dependencies among transactions',
    });
    expect(isSerializationFailure(err)).toBe(true);
  });

  it('recognises a bare 40001 original code from the adapter', () => {
    expect(isSerializationFailure(driverAdapterError({ originalCode: '40001' }))).toBe(true);
  });

  it.each([
    [
      'a unique violation',
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
    ],
    ['another adapter error', driverAdapterError({ kind: 'UniqueConstraintViolation' })],
    ['a plain error', new Error('boom')],
    ['a non-error', 'P2034'],
    ['null', null],
  ])('does not treat %s as a serialization failure', (_label, err) => {
    expect(isSerializationFailure(err)).toBe(false);
  });
});

describe('isForeignKeyViolation', () => {
  it("recognises Prisma's own foreign-key code (P2003) -- verified against the real driver adapter", () => {
    const err = new Prisma.PrismaClientKnownRequestError('fk', {
      code: 'P2003',
      clientVersion: 'test',
    });
    expect(isForeignKeyViolation(err)).toBe(true);
  });

  it('also recognises the raw driver-adapter form, in case it escapes unmapped', () => {
    expect(
      isForeignKeyViolation(driverAdapterError({ kind: 'ForeignKeyConstraintViolation' })),
    ).toBe(true);
    expect(isForeignKeyViolation(driverAdapterError({ originalCode: '23503' }))).toBe(true);
  });

  it.each([
    [
      'a unique violation',
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
    ],
    ['a serialization failure', driverAdapterError({ kind: 'TransactionWriteConflict' })],
    ['a plain error', new Error('boom')],
    ['null', null],
  ])('does not treat %s as a foreign-key violation', (_label, err) => {
    expect(isForeignKeyViolation(err)).toBe(false);
  });
});

describe('isUniqueViolation', () => {
  it("recognises Prisma's own unique-constraint code (P2002)", () => {
    const err = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test',
    });
    expect(isUniqueViolation(err)).toBe(true);
  });

  it('recognises the pg driver adapter form (SQLSTATE 23505)', () => {
    expect(isUniqueViolation(driverAdapterError({ kind: 'UniqueConstraintViolation' }))).toBe(true);
    expect(isUniqueViolation(driverAdapterError({ originalCode: '23505' }))).toBe(true);
  });

  it.each([
    [
      'a foreign-key violation',
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: 'test' }),
    ],
    [
      'an adapter error of another kind',
      driverAdapterError({ kind: 'ForeignKeyConstraintViolation' }),
    ],
    ['a plain error', new Error('boom')],
    ['a non-error', 'P2002'],
  ])('does not mistake %s for one', (_label, err) => {
    expect(isUniqueViolation(err)).toBe(false);
  });
});
