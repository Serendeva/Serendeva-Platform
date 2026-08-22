'use client';

import { useGarments } from '@serendeva/api-client';
import { api } from '@/lib/api';
import styles from '@/styles/dashboard.module.css';

export function CatalogList(): React.ReactNode {
  const garments = useGarments(api, { page: 1, pageSize: 20, order: 'desc', sort: 'createdAt' });

  if (garments.isError) {
    return (
      <div className={styles.error}>
        {garments.error instanceof Error ? garments.error.message : 'Catalog data could not load.'}
      </div>
    );
  }

  return (
    <section className={styles.tableCard}>
      <p className={styles.cardLabel}>Wardrobe catalog</p>
      {garments.data && garments.data.length > 0 ? (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Style</th>
              <th>Favorite</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {garments.data.map((garment) => (
              <tr key={garment.id}>
                <td>{garment.name ?? 'Untitled garment'}</td>
                <td>{garment.style ?? 'Unstyled'}</td>
                <td>{garment.isFavorite ? 'Yes' : 'No'}</td>
                <td>
                  <span className={styles.status}>{garment.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className={styles.empty}>
          {garments.isLoading
            ? 'Loading catalog.'
            : 'No catalog items yet. Add garments through the wardrobe upload flow.'}
        </div>
      )}
    </section>
  );
}
