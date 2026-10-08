import { CatalogList } from '@/components/dashboard/catalog-list';
import styles from '@/styles/dashboard.module.css';

export const dynamic = 'force-dynamic';

export default function CatalogPage(): React.ReactNode {
  return (
    <>
      <section className={styles.header}>
        <div>
          <h1>Catalog</h1>
          <p>Your pieces, newest first.</p>
        </div>
      </section>
      <CatalogList />
    </>
  );
}
