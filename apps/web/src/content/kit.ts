/** Words the shared kit components show themselves, whatever page they are on (DESIGN_SYSTEM.md §8). */
export const PAGINATION_COPY = {
  nav: 'Pages',
  previous: 'Previous',
  next: 'Next',
  status: (page: number, totalPages: number): string => `Page ${page} of ${totalPages}`,
} as const;
