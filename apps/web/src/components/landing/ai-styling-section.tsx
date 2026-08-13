import { Calendar, ChartColumn, Sparkles } from 'lucide-react';
import Image from 'next/image';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Eyebrow } from '@/components/ui/eyebrow';
import styles from '@/app/landing.module.css';

export function AiStylingSection(): React.ReactNode {
  return (
    <section id="styling" className={`${styles.inner} ${styles.bento}`}>
      <div className={styles.bentoHeading}>
        <Eyebrow>Your Personal Couturier</Eyebrow>
        <h2 className={styles.title}>AI Assistant &amp; Intelligent Styling</h2>
      </div>

      <div className={styles.bentoGrid}>
        <div className={`${styles.photo} ${styles.bentoMain}`}>
          <Image
            src="/landing/ai-styling.png"
            alt="A charcoal blazer, silk camisole and jewellery laid out on marble"
            fill
            sizes="(max-width: 820px) 100vw, 66vw"
            style={{ objectFit: 'cover' }}
          />
          <div className={styles.glass}>
            <div className={styles.glassTop}>
              <Sparkles size={22} strokeWidth={1.5} aria-hidden />
              <p className={styles.glassTitle}>Outfit Suggested</p>
              <Badge>Mobile exclusive</Badge>
            </div>
            <div className={styles.glassBottom}>
              <div>
                <p className={styles.metaLabel}>Occasion</p>
                <p className={styles.metaValue}>Gala Dinner</p>
              </div>
              <div>
                <p className={styles.metric}>98%</p>
                <p className={styles.metricLabel}>Fit Match</p>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.bentoSide}>
          <Card className={styles.bentoCard}>
            <div className={styles.bentoCardTop}>
              <ChartColumn size={24} strokeWidth={1.5} aria-hidden />
            </div>
            <h3>Style Score</h3>
            <p>
              Keep your collection legible with wardrobe statistics and garment status counts,
              straight from your account.
            </p>
          </Card>
          <Card className={styles.bentoCard}>
            <div className={styles.bentoCardTop}>
              <Calendar size={24} strokeWidth={1.5} aria-hidden />
              <Badge>App feature</Badge>
            </div>
            <h3>Style Calendar</h3>
            <p>
              Plan your looks ahead of time and sync your wardrobe with your schedule, in the mobile
              app.
            </p>
          </Card>
        </div>
      </div>
    </section>
  );
}
