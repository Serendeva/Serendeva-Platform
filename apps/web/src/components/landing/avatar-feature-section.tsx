import Image from 'next/image';
import styles from '@/app/landing.module.css';

export function AvatarFeatureSection(): React.ReactNode {
  return (
    <section id="features" className={styles.section}>
      <div className={`${styles.inner} ${styles.splitGrid}`}>
        <div className={`${styles.imageFrame} ${styles.square}`}>
          <Image
            src="/landing/avatar-3d.png"
            alt="3D avatar fitting preview"
            fill
            sizes="(max-width: 820px) 100vw, 46vw"
            style={{ objectFit: 'cover' }}
          />
        </div>
        <div className={styles.copy}>
          <span className={styles.label}>The 3D Experience</span>
          <h2 className={styles.heading}>Precision Drape, Perfect Fit.</h2>
          <p className={styles.bodyText}>
            Build a personal avatar and review garments as they move from upload to processing to
            ready state, backed by the live avatar and wardrobe endpoints.
          </p>
        </div>
      </div>
    </section>
  );
}
