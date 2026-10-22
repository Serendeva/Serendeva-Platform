import Image from 'next/image';
import { Eyebrow } from '@/components/ui/eyebrow';
import styles from '@/app/landing.module.css';

export function AvatarFeatureSection(): React.ReactNode {
  return (
    <section id="features" className={styles.mirror}>
      <div className={`${styles.inner} ${styles.mirrorInner}`}>
        <div className={`${styles.photo} ${styles.mirrorPhoto}`}>
          <Image
            src="/landing/avatar-3d.png"
            alt="A 3D avatar wearing a draped satin gown on a digital fitting display"
            fill
            sizes="(max-width: 820px) 100vw, 44vw"
            style={{ objectFit: 'cover' }}
          />
        </div>
        <div className={styles.mirrorCopy}>
          <Eyebrow>The Digital Mirror</Eyebrow>
          <h2 className={styles.title}>
            Precision Drape,
            <br />
            Perfect Fit.
          </h2>
          <p className={styles.lead}>
            Build an avatar from your own measurements and see each piece on it before you wear it.
            Garments move from upload to processing to ready, live, as the platform works.
          </p>
        </div>
      </div>
    </section>
  );
}
