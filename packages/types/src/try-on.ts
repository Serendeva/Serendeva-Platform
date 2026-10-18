import { z } from 'zod';

/** Single source for the try-on option sets: shared by the public request and the worker contract. */
export const TRY_ON_OUTPUT = ['PREVIEW', 'SCENE', 'BOTH'] as const;
export const TRY_ON_POSE = ['FRONT_STANDING', 'THREE_QUARTER_STANDING'] as const;
export type TryOnOutput = (typeof TRY_ON_OUTPUT)[number];
export type TryOnPose = (typeof TRY_ON_POSE)[number];

export const avatarTryOnRequestSchema = z
  .object({
    outfitId: z.string().min(1),
    output: z.enum(TRY_ON_OUTPUT).default('BOTH'),
    pose: z.enum(TRY_ON_POSE).default('FRONT_STANDING'),
  })
  .strict();
export type AvatarTryOnRequest = z.infer<typeof avatarTryOnRequestSchema>;

/** 202: a render was queued; the result arrives via `job:completed` / `GET /jobs/:jobId`. */
export interface TryOnQueuedResponse {
  readonly jobId: string;
  readonly status: 'QUEUED';
  readonly estimatedSeconds: number;
}

/** 200: a render that provably matches the current avatar, outfit content and options. */
export interface TryOnRenderResponse {
  readonly avatarId: string;
  readonly outfitId: string;
  readonly previewUrl: string;
  readonly sceneUrl: string | null;
  readonly thumbnailUrl: string | null;
  readonly cached: true;
}
