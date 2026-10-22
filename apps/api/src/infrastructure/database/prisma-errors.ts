import { Prisma } from '@serendeva/database';

/**
 * True when Postgres aborted a transaction with a serialization failure (SQLSTATE 40001), which
 * the caller should retry. Prisma reports it as `P2034` on its own engine, but with the pg driver
 * adapter it escapes (often at COMMIT) as a raw `DriverAdapterError` whose `cause.kind` is
 * `TransactionWriteConflict` -- both forms must be handled.
 */
export function isSerializationFailure(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code === 'P2034';
  if (!(err instanceof Error) || err.name !== 'DriverAdapterError') return false;
  const cause = (err as { cause?: { kind?: unknown; originalCode?: unknown } }).cause;
  return cause?.kind === 'TransactionWriteConflict' || cause?.originalCode === '40001';
}

/**
 * True when an insert/update referenced a row that does not exist (SQLSTATE 23503). The pg driver
 * adapter currently maps it to Prisma's `P2003`; the raw adapter form is accepted too so a future
 * adapter change cannot silently turn a clean 404 into a 500.
 */
export function isForeignKeyViolation(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code === 'P2003';
  if (!(err instanceof Error) || err.name !== 'DriverAdapterError') return false;
  const cause = (err as { cause?: { kind?: unknown; originalCode?: unknown } }).cause;
  return cause?.kind === 'ForeignKeyConstraintViolation' || cause?.originalCode === '23503';
}

/**
 * True when an insert/update broke a unique constraint or unique index (SQLSTATE 23505). The pg
 * driver adapter currently maps it to Prisma's `P2002`; the raw adapter form is accepted too.
 */
export function isUniqueViolation(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code === 'P2002';
  if (!(err instanceof Error) || err.name !== 'DriverAdapterError') return false;
  const cause = (err as { cause?: { kind?: unknown; originalCode?: unknown } }).cause;
  return cause?.kind === 'UniqueConstraintViolation' || cause?.originalCode === '23505';
}

/** P2025: an update/delete matched no row (here: a conditional write whose condition no longer holds). */
export function isRecordNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
}
