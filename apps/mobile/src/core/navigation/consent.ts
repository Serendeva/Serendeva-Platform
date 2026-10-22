/**
 * Where the body-data consent screen sends the person once they have allowed it. A closed
 * union of plain names, so it can sit in navigation params (no callbacks).
 */
export type ConsentResumeTarget = 'BodyScanCamera' | 'Profile';
