import type { Prisma } from '@serendeva/database';

export const ATTEMPT_FAILED_MESSAGE = 'Avatar generation failed. Please try again.';

interface FailedAttempt {
  readonly avatarId: string;
  /** Recorded in `Avatar.errorMessage` (never returned to clients as-is). */
  readonly message: string;
  /** When given, only settle if this is still the avatar's current job (ignore superseded jobs). */
  readonly jobId?: string;
}

/**
 * Ends a failed generation attempt without destroying what the user already has.
 *
 * Regenerating an avatar flips it to GENERATING while its previous mesh is still stored. If the
 * attempt then fails (bad photo, queue down, worker error), an avatar that had a mesh goes back to
 * READY -- still usable for try-on, with the failure recorded -- and only an avatar that never had
 * one becomes FAILED. Both writes are conditioned on `status = GENERATING`, so a late or duplicate
 * failure can never clobber an avatar that has since moved on, and `updateMany` keeps a row deleted
 * mid-flight a harmless no-op (see AvatarResultHandler's P2025 notes).
 *
 * `jobId`, when given, must be the attempt's own job -- or the avatar must not have recorded one
 * yet (`claimGenerating` clears it, and it is set a few steps in) -- so a failure from a superseded
 * attempt cannot settle a newer one.
 *
 * On restore, `processedAt` is bumped: the model key is shared by every attempt
 * (`users/{u}/avatar/{id}/model.glb`), so a worker that failed late may already have overwritten
 * it, and try-on renders cached against the old `processedAt` must not be trusted.
 */
export async function settleFailedAttempt(
  db: Pick<Prisma.TransactionClient, 'avatar'>,
  { avatarId, message, jobId }: FailedAttempt,
): Promise<void> {
  const current = {
    id: avatarId,
    status: 'GENERATING' as const,
    ...(jobId ? { OR: [{ jobId: null }, { jobId }] } : {}),
  };
  await db.avatar.updateMany({
    where: { ...current, meshKey: { not: null } },
    data: { status: 'READY', errorMessage: message, processedAt: new Date() },
  });
  await db.avatar.updateMany({
    where: { ...current, meshKey: null },
    data: { status: 'FAILED', errorMessage: message },
  });
}
