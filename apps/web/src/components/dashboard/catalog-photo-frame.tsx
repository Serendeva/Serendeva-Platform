import Image from 'next/image';
import type { ReactElement } from 'react';
import { CATALOG_COPY } from '@/content/catalog';
import styles from '@/styles/catalog.module.css';

interface CatalogPhotoFrameProps {
  /** A signed storage link, a blob: link to a chosen file, or null. */
  readonly url: string | null;
  readonly alt: string;
}

/**
 * A large 4:5 photo, or the empty frame when there is none yet. Not optimised by Next: signed links
 * expire and blob: links exist only in this tab. The CSP's img-src allows both.
 */
export function CatalogPhotoFrame({ url, alt }: CatalogPhotoFrameProps): ReactElement {
  return (
    <div className={styles.frame}>
      {url ? (
        <Image src={url} alt={alt} fill sizes="20rem" unoptimized />
      ) : (
        <p className={styles.frameEmpty}>{CATALOG_COPY.noPhoto}</p>
      )}
    </div>
  );
}
