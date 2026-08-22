import styles from '@/styles/dashboard.module.css';

export default function ApiKeysPage() {
  return (
    <main className={styles.card}>
      <h1>API keys</h1>
      <p className={styles.muted}>
        API key management belongs to the future B2B surface and is not wired to a placeholder
        backend.
      </p>
    </main>
  );
}
