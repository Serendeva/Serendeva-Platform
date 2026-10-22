import Image from 'next/image';
import { ButtonLink } from '@/components/ui/button';
import styles from '@/app/landing.module.css';

export function HeroSection(): React.ReactNode {
  return (
    <section id="about" className={`${styles.inner} ${styles.hero}`}>
      <div className={styles.heroCopy}>
        <h1 className={styles.display}>
          Your Wardrobe,
          <br />
          Refined.
        </h1>
        <p className={styles.lead}>
          Curate, organize, and elevate your personal collection with meticulous precision and
          effortless grace. The full Séréndeva experience is built for mobile.
        </p>
        <div className={styles.buttonRow}>
          <ButtonLink href="/register">Create account</ButtonLink>
          <ButtonLink href="/login">Sign In</ButtonLink>
        </div>
      </div>
      <div className={`${styles.photo} ${styles.heroPhoto}`}>
        <Image
          src="/landing/hero.png"
          alt="A minimalist walk-in closet with organised garments in cream, beige and charcoal"
          fill
          sizes="(max-width: 820px) 100vw, 44vw"
          priority
          style={{ objectFit: 'cover' }}
        />
      </div>
    </section>
  );
}
