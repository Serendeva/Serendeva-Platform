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

/**
 * The range the API accepts for a stated height, in centimetres (`AVATAR_HEIGHT_MIN_CM` and
 * `AVATAR_HEIGHT_MAX_CM` in the API's avatar DTO). Wide on purpose: it only stops typos.
 */
export const AVATAR_HEIGHT_MIN_CM = 50;
export const AVATAR_HEIGHT_MAX_CM = 250;

/**
 * Reads what the person typed as a height in centimetres: "172", "172.5" or "172,5". Returns null when it is
 * empty, not a number, or outside the range the API accepts.
 */
export function parseHeightCm(text: string): number | null {
  const normalised = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(normalised)) return null;
  const height = Number(normalised);
  return height >= AVATAR_HEIGHT_MIN_CM && height <= AVATAR_HEIGHT_MAX_CM
    ? height
    : null;
}

export interface BodyPhotos {
  /** Required: the API cannot build an avatar without a front view. */
  readonly front: BodyPhoto;
  /** Optional, improves proportions. */
  readonly side?: BodyPhoto;
  /**
   * Required since contract 1.3.0: the person's stated height in centimetres. It fixes the avatar's scale
   * (a photo alone cannot tell how tall someone is), so the API refuses photos without it.
   */
  readonly heightCm: number;
}
