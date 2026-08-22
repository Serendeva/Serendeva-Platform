'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@serendeva/api-client';
import { api } from '@/lib/api';
import styles from '@/styles/dashboard.module.css';

interface CatalogDetailProps {
  readonly id: string;
}

export function CatalogDetail({ id }: CatalogDetailProps): React.ReactNode {
  const garment = useQuery({
    queryKey: queryKeys.wardrobe.detail(id),
    queryFn: () => api.wardrobe.getGarment(id),
  });

  if (garment.isError) {
    return (
      <div className={styles.error}>
        {garment.error instanceof Error ? garment.error.message : 'Garment could not load.'}
      </div>
    );
  }

  return (
    <section className={styles.card}>
      <p className={styles.cardLabel}>Garment detail</p>
      {garment.data ? (
        <>
          <h1>{garment.data.name ?? 'Untitled garment'}</h1>
          <p className={styles.muted}>
            {garment.data.category ?? 'Unsorted'} · {garment.data.style ?? 'Unstyled'}
          </p>
          <p>
            <span className={styles.status}>{garment.data.status}</span>
          </p>
        </>
      ) : (
        <p className={styles.muted}>
          {garment.isLoading ? 'Loading garment.' : 'No garment found.'}
        </p>
      )}
    </section>
  );
}
