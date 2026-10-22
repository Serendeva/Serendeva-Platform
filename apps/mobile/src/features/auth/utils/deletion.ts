/** "20 November 2026": the day, from an ISO time, in the device's zone. */
export function describePurgeDate(purgeAt: string): string {
  return new Date(purgeAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
