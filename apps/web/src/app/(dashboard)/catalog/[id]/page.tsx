import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { CatalogDetail } from '@/components/dashboard/catalog-detail';
import styles from '@/styles/dashboard.module.css';

export const dynamic = 'force-dynamic';

interface CatalogItemPageProps {
  readonly params: Promise<{ id: string }>;
}

export default async function CatalogItemPage({
  params,
}: CatalogItemPageProps): Promise<React.ReactNode> {
  const { id } = await params;
  return (
    <>
      {/* Rendered here, outside the client component, so every state (and the server render) has it. */}
      <Link href="/catalog" className={styles.backLink}>
        <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
        Back to catalog
      </Link>
      <CatalogDetail id={id} />
    </>
  );
}
