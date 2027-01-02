import type { ReactElement } from 'react';
import { PAGINATION_COPY } from '@/content/kit';
import { Button, ButtonLink } from './button';
import styles from './data.module.css';

interface PaginationProps {
  /** 1-based, as the API counts. */
  readonly page: number;
  readonly totalPages: number;
  /** The link to a page; the page lives in the URL, so Back and a shared link keep it (§6). */
  readonly hrefFor: (page: number) => string;
}

/** Previous and Next under a server-paginated table, with where you are between them (§5.1). */
export function Pagination({ page, totalPages, hrefFor }: PaginationProps): ReactElement | null {
  if (totalPages <= 1) return null;

  const step = (label: string, target: number): ReactElement =>
    target >= 1 && target <= totalPages ? (
      <ButtonLink variant="secondary" size="sm" href={hrefFor(target)}>
        {label}
      </ButtonLink>
    ) : (
      <Button variant="secondary" size="sm" disabled>
        {label}
      </Button>
    );

  return (
    <nav aria-label={PAGINATION_COPY.nav} className={styles.pagination}>
      {step(PAGINATION_COPY.previous, page - 1)}
      <p className={styles.pageStatus}>{PAGINATION_COPY.status(page, totalPages)}</p>
      {step(PAGINATION_COPY.next, page + 1)}
    </nav>
  );
}
