/** Bytes `value` takes as JSON. */
function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value));
}

/**
 * The leading garments of `garments` that fit `data` inside `maxBytes` once they are added to it.
 *
 * `garments` arrive best-ranked first, so what is dropped is always the tail: the garments the run would have
 * considered last. Order is kept and nothing is changed inside a garment. `dataWithoutGarments` is the rest of
 * the payload with an empty `garments` list; if even that is over budget no garment is returned.
 */
export function takeGarmentsWithinBudget<T>(
  dataWithoutGarments: unknown,
  garments: readonly T[],
  maxBytes: number,
): T[] {
  // An empty `garments: []` already counts for the two brackets, so only the items and their commas remain.
  let usedBytes = jsonBytes(dataWithoutGarments);
  const kept: T[] = [];
  for (const garment of garments) {
    const separatorBytes = kept.length === 0 ? 0 : 1;
    const nextBytes = usedBytes + separatorBytes + jsonBytes(garment);
    if (nextBytes > maxBytes) break;
    usedBytes = nextBytes;
    kept.push(garment);
  }
  return kept;
}
