import Image from 'next/image';
import Link from 'next/link';
import styles from '@/app/landing.module.css';

export function HeroSection(): React.ReactNode {
  return (
    <section id="about" className={`${styles.section} ${styles.paper}`}>
      <div className={`${styles.inner} ${styles.heroGrid}`}>
        <div className={styles.copy}>
          <h1 className={styles.title}>Your Wardrobe, Refined.</h1>
          <p className={styles.intro}>
            Curate, organize, and elevate a personal collection with the mobile-first Séréndeva
            wardrobe, avatar, and styling experience.
          </p>
          <div className={styles.buttonRow}>
            <Link href="/register" className={styles.button}>
              Create account
            </Link>
            <Link href="/dashboard" className={`${styles.button} ${styles.buttonGhost}`}>
              View portal
            </Link>
          </div>
        </div>
        <div className={`${styles.imageFrame} ${styles.portrait}`}>
          <Image
            src="/landing/hero.png"
            alt="Curated wardrobe with refined garments"
            fill
            sizes="(max-width: 820px) 100vw, 48vw"
            priority
            style={{ objectFit: 'cover' }}
          />
        </div>
      </div>
    </section>
  );
}
