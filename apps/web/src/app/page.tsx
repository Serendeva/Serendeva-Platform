import { AiStylingSection } from '@/components/landing/ai-styling-section';
import { AvatarFeatureSection } from '@/components/landing/avatar-feature-section';
import { CtaFooterSection } from '@/components/landing/cta-footer-section';
import { HeroSection } from '@/components/landing/hero-section';
import { LandingNav } from '@/components/landing/landing-nav';
import styles from './landing.module.css';

export default function LandingPage(): React.ReactNode {
  return (
    <div className={styles.page}>
      <LandingNav />
      <main>
        <HeroSection />
        <AvatarFeatureSection />
        <AiStylingSection />
        <CtaFooterSection />
      </main>
    </div>
  );
}
