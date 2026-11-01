/**
 * Where the body-data consent screen sends the person once they have allowed it. A closed
 * union of plain names, so it can sit in navigation params (no callbacks). Every target but
 * `Profile` is the name of a stack screen: the consent screen replaces itself with it, and a
 * refused write (`403 CONSENT_REQUIRED`) is routed from that screen. `BodyMeasurements` is the
 * measurements form; `AvatarMeasurements` is the same form on the way to an avatar, a separate
 * name so that the way it was reached survives the visit to the consent screen.
 */
export type ConsentResumeTarget =
  'BodyScanCamera' | 'BodyMeasurements' | 'AvatarMeasurements' | 'Profile';
