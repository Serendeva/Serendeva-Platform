/**
 * The R2 folder each kind of job owns (CONTRACTS_AND_EVENTS.md §6). Result handlers declare these so
 * `ResultAssetsService` can prove a worker only named files inside its own job's folder.
 */
type Owner = { readonly userId: string | null; readonly entityId: string | null };

/** `users/{userId}/garments/{garmentId}/`, or null when the job has no owner or entity. */
export function garmentFolder({ userId, entityId }: Owner): string | null {
  return userId && entityId ? `users/${userId}/garments/${entityId}/` : null;
}

/** `users/{userId}/avatar/{avatarId}/`, or null when the job has no owner or entity. */
export function avatarFolder({ userId, entityId }: Owner): string | null {
  return userId && entityId ? `users/${userId}/avatar/${entityId}/` : null;
}
