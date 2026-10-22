'use client';

import { useAvatar, useGarments, useWardrobeStats } from '@serendeva/api-client';
import { ButtonLink } from '@/components/ui/button';
import { api } from '@/lib/api';
import styles from '@/styles/dashboard.module.css';

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Dashboard data could not be loaded.';
}

export function DashboardOverview(): React.ReactNode {
  const stats = useWardrobeStats(api);
  const garments = useGarments(api, { page: 1, pageSize: 5, order: 'desc', sort: 'createdAt' });
  const avatar = useAvatar(api);

  const readyCount = garments.data?.filter((garment) => garment.status === 'READY').length ?? 0;
  const avatarStatus = avatar.data?.status ?? (avatar.isError ? 'NOT CREATED' : 'LOADING');

  return (
    <>
      <section className={styles.header}>
        <div>
          <h1>Dashboard</h1>
          <p>Live status from auth-protected wardrobe and avatar endpoints.</p>
        </div>
        <ButtonLink href="/catalog">Open catalog</ButtonLink>
      </section>

      {stats.isError || garments.isError ? (
        <div className={styles.error}>
          {formatError(stats.error ?? garments.error)} Check that the API is running and you are
          signed in.
        </div>
      ) : null}

      <section className={styles.grid}>
        <article className={styles.card}>
          <p className={styles.cardLabel}>Garments</p>
          <p className={styles.metric}>
            {stats.data?.totalCount ?? garments.data?.length ?? '...'}
          </p>
        </article>
        <article className={styles.card}>
          <p className={styles.cardLabel}>Ready items</p>
          <p className={styles.metric}>{garments.isLoading ? '...' : readyCount}</p>
        </article>
        <article className={styles.card}>
          <p className={styles.cardLabel}>Avatar</p>
          <p className={`${styles.metric} ${styles.metricText}`}>{avatarStatus}</p>
        </article>
      </section>

      <section className={styles.wideGrid}>
        <article className={styles.tableCard}>
          <p className={styles.cardLabel}>Recent garments</p>
          {garments.data && garments.data.length > 0 ? (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {garments.data.map((garment) => (
                  <tr key={garment.id}>
                    <td>{garment.name ?? 'Untitled garment'}</td>
                    <td>{garment.category ?? 'Unsorted'}</td>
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
                ? 'Loading wardrobe data.'
                : 'No garments yet. Uploads are available through the completed wardrobe API.'}
            </div>
          )}
        </article>

        <article className={styles.card}>
          <p className={styles.cardLabel}>Categories</p>
          {stats.data && Object.keys(stats.data.byCategory).length > 0 ? (
            Object.entries(stats.data.byCategory).map(([category, count]) => (
              <p key={category} className={styles.categoryRow}>
                <span>{category}</span> <span className={styles.muted}>{count}</span>
              </p>
            ))
          ) : (
            <p className={styles.muted}>
              {stats.isLoading ? 'Loading category counts.' : 'No category counts available.'}
            </p>
          )}
        </article>
      </section>
    </>
  );
}
