import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { LegalPage } from '@/components/legal/legal-page';
import { PRIVACY_NOTICE } from '@/content/legal';

export const metadata: Metadata = {
  title: 'Privacy notice — Séréndeva',
  description: PRIVACY_NOTICE.summary,
};

export default function PrivacyPage(): ReactElement {
  return <LegalPage document={PRIVACY_NOTICE} />;
}
