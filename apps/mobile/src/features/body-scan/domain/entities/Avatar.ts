import type { AvatarResponse } from '@serendeva/types';

/** The user's avatar as the API returns it (`GET /avatar`). `meshUrl` is signed and short-lived. */
export type Avatar = AvatarResponse;

/** Still being built by the AI worker: show progress and keep checking. */
export function isGenerating(avatar: Pick<Avatar, 'status'>): boolean {
  return avatar.status === 'PENDING' || avatar.status === 'GENERATING';
}

/** Ready to show in 3D: finished, with a model to load. */
export function isViewable(
  avatar: Pick<Avatar, 'status' | 'meshUrl'>,
): boolean {
  return avatar.status === 'READY' && avatar.meshUrl !== null;
}

/** A photo on the device, about to be uploaded. */
export interface BodyPhoto {
  readonly uri: string;
  readonly mimeType: string;
  readonly fileName: string;
}

export interface BodyPhotos {
  /** Required: the API cannot build an avatar without a front view. */
  readonly front: BodyPhoto;
  /** Optional, improves proportions. */
  readonly side?: BodyPhoto;
}
