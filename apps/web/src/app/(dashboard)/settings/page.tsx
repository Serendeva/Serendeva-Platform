import styles from '@/styles/dashboard.module.css';

export default function SettingsPage() {
  return (
    <main className={styles.card}>
      <h1>Settings</h1>
      <p className={styles.muted}>
        Vendor settings are intentionally unavailable until the vendor module leaves its placeholder
        state.
      </p>
    </main>
  );
}
