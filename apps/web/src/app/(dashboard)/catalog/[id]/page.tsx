import { CatalogDetail } from '@/components/dashboard/catalog-detail';

export const dynamic = 'force-dynamic';

export default async function CatalogItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CatalogDetail id={id} />;
}
