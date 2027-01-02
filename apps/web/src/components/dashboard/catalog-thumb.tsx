import Image from 'next/image';
import type { ReactElement } from 'react';
import { CATALOG_COPY } from '@/content/catalog';
import styles from '@/styles/catalog.module.css';

interface CatalogThumbProps {
  /** The signed photo link, or null when the item has none. */
  readonly url: string | null;
}

/**
 * A table row's photo, 48 by 60. Decorative: the name is in the next cell. Next's optimiser is
 * skipped: it would cache a signed link that stops working after an hour.
 */
export function CatalogThumb({ url }: CatalogThumbProps): ReactElement {
  if (!url) return <span className={styles.noPhoto}>{CATALOG_COPY.noPhoto}</span>;
  return <Image className={styles.thumb} src={url} alt="" width={48} height={60} unoptimized />;
}
