import Image from 'next/image';
import styles from '@/app/landing.module.css';

export function AiStylingSection(): React.ReactNode {
  return (
    <section className={`${styles.section} ${styles.paper}`}>
      <div className={styles.inner}>
        <div className={styles.sectionHeader}>
          <span className={styles.label}>Your Personal Stylist</span>
          <h2 className={styles.heading}>AI Assistant & Intelligent Styling</h2>
        </div>

        <div className={styles.featureGrid}>
          <div className={`${styles.imageFrame} ${styles.wide}`}>
            <Image
              src="/landing/ai-styling.png"
              alt="Wardrobe flatlay used for outfit planning"
              fill
              sizes="(max-width: 820px) 100vw, 62vw"
              style={{ objectFit: 'cover' }}
            />
          </div>
          <div className={styles.featureStack}>
            <article className={styles.featureCard}>
              <div className={styles.cardTop}>
                <span className={styles.symbol}>S</span>
              </div>
              <h3>Style Score</h3>
              <p>
                Keep the collection legible with wardrobe statistics and garment status counts from
                the API.
              </p>
            </article>
            <article className={styles.featureCard}>
              <div className={styles.cardTop}>
                <span className={styles.symbol}>C</span>
                <span className={styles.badge}>Next phase</span>
              </div>
              <h3>Style Calendar</h3>
              <p>
                Calendar planning is represented in the product story, but remains disabled until
                the backend module leaves its placeholder state.
              </p>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
