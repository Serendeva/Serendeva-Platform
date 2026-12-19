import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { THEME_COOKIE, parseThemePreference, themeAttributeFor } from '@/lib/theme';
import { Providers } from './providers';
import '@serendeva/ui/tokens.css';
import './globals.css';

// Self-hosted (see ./fonts/README.md): a build that downloaded these from Google failed at random in CI.
const inter = localFont({
  src: './fonts/inter-latin-variable.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});
const playfair = localFont({
  src: './fonts/playfair-display-latin-500-700.woff2',
  weight: '500 700',
  variable: '--font-playfair',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Séréndeva — Your Wardrobe, Refined',
  description: 'Digital wardrobe, avatar, and styling tools for the Séréndeva platform.',
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}): Promise<ReactNode> {
  // Read on the server so the first paint already has the right theme (no flash). With no cookie the
  // attribute is left off and `prefers-color-scheme` decides.
  const stored = (await cookies()).get(THEME_COOKIE)?.value;
  const theme = themeAttributeFor(parseThemePreference(stored));

  return (
    <html lang="en" data-theme={theme} className={`${inter.variable} ${playfair.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
