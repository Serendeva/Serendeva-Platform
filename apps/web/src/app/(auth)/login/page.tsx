import { AuthForm } from '@/components/auth/auth-form';
import { Wordmark } from '@/components/ui/wordmark';
import styles from '../auth.module.css';

export const dynamic = 'force-dynamic';

export default function LoginPage(): React.ReactNode {
  return (
    <main className={styles.shell}>
      <section className={styles.panel}>
        <Wordmark />
        <div className={styles.panelText}>
          <h1>Welcome back.</h1>
          <p>Continue into the portal with the same token flow used by the API.</p>
        </div>
      </section>
      <section className={styles.formSide}>
        <AuthForm mode="login" />
      </section>
    </main>
  );
}
