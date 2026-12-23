import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { LegalPage } from '@/components/legal/legal-page';
import { TERMS_OF_USE } from '@/content/legal';

export const metadata: Metadata = {
  title: 'Terms of use — Séréndeva',
  description: TERMS_OF_USE.summary,
};

export default function TermsPage(): ReactElement {
  return <LegalPage document={TERMS_OF_USE} />;
}
