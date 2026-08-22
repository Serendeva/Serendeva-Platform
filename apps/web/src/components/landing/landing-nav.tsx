import Link from 'next/link';
import styles from '@/app/landing.module.css';

export function LandingNav(): React.ReactNode {
  return (
    <nav className={styles.nav} aria-label="Primary">
      <Link href="/" className={styles.brand}>
        SÉRÉNDEVA
      </Link>
      <div className={styles.navLinks}>
        <Link href="#about">About</Link>
        <Link href="#features">Features</Link>
        <Link href="#contact">Contact</Link>
      </div>
      <Link href="/login" className={`${styles.button} ${styles.buttonGhost}`}>
        Sign in
      </Link>
    </nav>
  );
}
