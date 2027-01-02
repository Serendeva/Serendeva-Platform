import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { CatalogList } from '@/components/dashboard/catalog-list';
import { ButtonLink } from '@/components/ui/button';
import { CATALOG_COPY } from '@/content/catalog';
import styles from '@/styles/dashboard.module.css';

export const metadata: Metadata = { title: 'Catalog — Séréndeva' };

interface CatalogPageProps {
  readonly searchParams: Promise<{ readonly page?: string | string[] }>;
}

/** Read on the server, so the first HTML already holds the table's loading rows. */
export default async function CatalogPage({
  searchParams,
}: CatalogPageProps): Promise<ReactElement> {
  const { page } = await searchParams;
  return (
    <main>
      <div className={styles.header}>
        <div>
          <h1>{CATALOG_COPY.title}</h1>
          <p>{CATALOG_COPY.intro}</p>
        </div>
        <ButtonLink href="/catalog/new">{CATALOG_COPY.addItem}</ButtonLink>
      </div>
      <CatalogList pageParam={typeof page === 'string' ? page : null} />
    </main>
  );
}
