import { CatalogList } from '@/components/dashboard/catalog-list';
import styles from '@/styles/dashboard.module.css';

export const dynamic = 'force-dynamic';

export default function CatalogPage() {
  return (
    <>
      <section className={styles.header}>
        <div>
          <h1>Catalog</h1>
          <p>Garments returned by the completed wardrobe API.</p>
        </div>
      </section>
      <CatalogList />
    </>
  );
}
