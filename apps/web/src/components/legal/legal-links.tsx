import Link from 'next/link';
import type { ReactElement } from 'react';
import { LEGAL_LINKS } from '@/content/legal';

/** The Privacy and Terms links, for every footer (landing, portal, the legal pages themselves). */
export function LegalLinks(): ReactElement {
  return (
    <>
      {LEGAL_LINKS.map((link) => (
        <Link key={link.href} href={link.href}>
          {link.label}
        </Link>
      ))}
    </>
  );
}
