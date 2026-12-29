/** Words the shared kit components show themselves, whatever page they are on (DESIGN_SYSTEM.md §8). */
export const PAGINATION_COPY = {
  nav: 'Pages',
  previous: 'Previous',
  next: 'Next',
  status: (page: number, totalPages: number): string => `Page ${page} of ${totalPages}`,
} as const;

/** In place of a number hidden by k-anonymity (DESIGN_SYSTEM.md §5.3): never a number, never a hint. */
export const SUPPRESSED_COPY = 'Not enough data to show';
