import styles from '@/styles/dashboard.module.css';

export default function AnalyticsPage() {
  return (
    <main className={styles.card}>
      <h1>Analytics</h1>
      <p className={styles.muted}>
        B2B analytics endpoints are still Phase 2. This route stays disabled until the backend
        module exists.
      </p>
    </main>
  );
}
