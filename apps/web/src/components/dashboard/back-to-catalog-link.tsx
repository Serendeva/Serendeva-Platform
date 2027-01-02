import Link from 'next/link';
import type { ReactElement } from 'react';
import { CATALOG_COPY } from '@/content/catalog';
import styles from '@/styles/catalog.module.css';

/** The back link at the top of an item page (DESIGN_SYSTEM.md §6). */
export function BackToCatalogLink(): ReactElement {
  return (
    <Link className={styles.backLink} href="/catalog">
      {CATALOG_COPY.backToCatalog}
    </Link>
  );
}
