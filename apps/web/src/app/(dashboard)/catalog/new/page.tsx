import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { CatalogNewItem } from '@/components/dashboard/catalog-new-item';

export const metadata: Metadata = { title: 'Add an item — Séréndeva' };

export default function NewCatalogItemPage(): ReactElement {
  return (
    <main>
      <CatalogNewItem />
    </main>
  );
}
