import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { CatalogEditItem } from '@/components/dashboard/catalog-edit-item';

export const metadata: Metadata = { title: 'Catalog item — Séréndeva' };

export default async function CatalogItemPage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  return (
    <main>
      <CatalogEditItem id={id} />
    </main>
  );
}
