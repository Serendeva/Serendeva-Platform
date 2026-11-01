import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Wordmark } from '@/components/ui/wordmark';
import styles from '@/app/landing.module.css';

export function LandingNav(): React.ReactNode {
  return (
    <header className={styles.nav}>
      <nav className={styles.navInner} aria-label="Primary">
        <Wordmark />
        <div className={styles.navLinks}>
          <Link href="#features" className={styles.navLink}>
            Features
          </Link>
          <Link href="#styling" className={styles.navLink}>
            Styling
          </Link>
          <Link href="#about" className={styles.navLink}>
            About
          </Link>
        </div>
        <ButtonLink href="/login">Sign In</ButtonLink>
      </nav>
    </header>
  );
}
