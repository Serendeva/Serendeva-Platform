import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { DesignGallery } from './design-gallery';

export const metadata: Metadata = { title: 'Design gallery — Séréndeva', robots: { index: false } };

/** Development only: every kit component in every variant and state (AGENTS/DESIGN_SYSTEM.md §5). */
export default function DesignPage(): ReactNode {
  if (process.env.NODE_ENV === 'production') notFound();
  return <DesignGallery />;
}
