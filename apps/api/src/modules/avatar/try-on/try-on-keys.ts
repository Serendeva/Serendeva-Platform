/**
 * R2 folder that holds one try-on job's artifacts (CONTRACTS_AND_EVENTS.md §6). The API signs
 * whatever key it stored, so every worker-returned key must be proven to live under it first.
 */
export function tryOnJobFolder(userId: string, outfitId: string, jobId: string): string {
  return `users/${userId}/outfits/${outfitId}/try-on/${jobId}/`;
}

/** True if every non-null key is inside `folder` (and contains no `..` segment). */
export function keysInsideTryOnFolder(folder: string, keys: readonly (string | null)[]): boolean {
  return keys.every((key) => key === null || (key.startsWith(folder) && !key.includes('..')));
}
