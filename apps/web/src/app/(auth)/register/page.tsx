import { AuthForm } from '@/components/auth/auth-form';
import { Wordmark } from '@/components/ui/wordmark';
import styles from '../auth.module.css';

export const dynamic = 'force-dynamic';

export default function RegisterPage(): React.ReactNode {
  return (
    <main className={styles.shell}>
      <section className={styles.panel}>
        <Wordmark />
        <div className={styles.panelText}>
          <h1>Start the collection.</h1>
          <p>Create an account, receive a token pair, and open the live dashboard.</p>
        </div>
      </section>
      <section className={styles.formSide}>
        <AuthForm mode="register" />
      </section>
    </main>
  );
}
