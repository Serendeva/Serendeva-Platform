import type { ReactNode } from 'react';
import { ApiKeysPanel } from '@/components/dashboard/api-keys-panel';
import styles from '@/styles/dashboard.module.css';

export const metadata = { title: 'API keys' };

export default function ApiKeysPage(): ReactNode {
  return (
    <main className={styles.card}>
      <h1>API keys</h1>
      <p className={styles.muted}>
        Your systems use this key to reach Séréndeva for your vendor account. There is one key at a
        time, and it is shown only once, when you generate it.
      </p>
      <ApiKeysPanel />
    </main>
  );
}
