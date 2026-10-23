/**
 * A value for the `Idempotency-Key` header (API_REFERENCE.md §1): 8 to 128 characters, letters,
 * digits and `_ . : -`. It only has to be unique per person and request, not secret, so where the
 * runtime has no `crypto.randomUUID` a timestamp and random digits will do.
 */
export function newIdempotencyKey(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  const random = (): string => Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${random()}${random()}`;
}
