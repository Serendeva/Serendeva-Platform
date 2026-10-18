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
