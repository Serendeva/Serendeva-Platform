import type { UserProfileResponse } from '@serendeva/types';

/**
 * The signed-in person's own account (`GET /users/me`). Body-scan reads one thing from it:
 * `bodyDataConsent`, whether they have allowed their body data (photos, measurements) to be
 * used. The server is the only source of truth; nothing about consent is stored on the device.
 */
export type Account = UserProfileResponse;

export function hasBodyDataConsent(
  account: Pick<Account, 'bodyDataConsent'>,
): boolean {
  return account.bodyDataConsent;
}
