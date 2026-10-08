'use client';

import { ApiClientError, queryKeys } from '@serendeva/api-client';
import type { GarmentResponse } from '@serendeva/types';
import { useQuery } from '@tanstack/react-query';
import { Shirt } from 'lucide-react';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/status-badge';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { api } from '@/lib/api';
import { enumLabel } from '@/lib/enum-label';
import { garmentStatusLabel } from '@/lib/status-labels';
import { viewState, type QueryResultLike } from '@/lib/view-state';
import styles from '@/styles/dashboard.module.css';
import { QueryErrorState, StaleNote } from './query-feedback';

interface CatalogDetailViewProps {
  readonly query: QueryResultLike<GarmentResponse>;
  readonly online: boolean;
}

function DetailRow({ term, value }: { readonly term: string; readonly value: string }): ReactNode {
  return (
    <div className={styles.detailRow}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function DetailSkeleton(): ReactNode {
  return (
    <div aria-busy="true">
      <div className={styles.header}>
        <Skeleton variant="title" width="short" />
      </div>
      <div className={styles.detailGrid}>
        <div className={styles.imageFrame}>
          <Skeleton variant="block" />
        </div>
        <Card>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    </div>
  );
}

export function CatalogDetailView({ query, online }: CatalogDetailViewProps): ReactNode {
  const { state, stale } = viewState(query);
  const garment = query.data;

  if (state === 'loading') return <DetailSkeleton />;
  if (!garment) {
    if (query.error instanceof ApiClientError && query.error.code === 'GARMENT_NOT_FOUND') {
      return (
        <Card>
          <EmptyState
            headingLevel="h1"
            title="We can't find this piece"
            description="It may have been removed from your wardrobe."
          />
        </Card>
      );
    }
    return (
      <Card>
        <QueryErrorState query={query} online={online} />
      </Card>
    );
  }

  const name = garment.name ?? 'Untitled garment';
  const imageUrl = garment.processedImageUrl ?? garment.thumbnailUrl;

  return (
    <>
      {stale ? <StaleNote paused={query.fetchStatus === 'paused'} /> : null}
      <section className={styles.header}>
        <h1>{name}</h1>
        <StatusBadge {...garmentStatusLabel(garment.status)} />
      </section>
      <div className={styles.detailGrid}>
        <div className={styles.imageFrame}>
          {imageUrl ? (
            // Signed URLs expire after an hour, so Next's image optimiser must not cache them.
            <Image
              src={imageUrl}
              alt={garment.name ?? 'Garment photo'}
              fill
              unoptimized
              sizes="(max-width: 860px) 100vw, 40rem"
              className={styles.image}
            />
          ) : (
            <Shirt className={styles.imagePlaceholder} size={48} strokeWidth={1.5} aria-hidden />
          )}
        </div>
        <Card>
          <dl className={styles.details}>
            <DetailRow
              term="Category"
              value={garment.category ? enumLabel(garment.category) : 'Unsorted'}
            />
            <DetailRow term="Style" value={garment.style ? enumLabel(garment.style) : 'Unstyled'} />
            <DetailRow term="Favourite" value={garment.isFavorite ? 'Yes' : 'No'} />
            <DetailRow term="Times worn" value={String(garment.wearCount)} />
          </dl>
        </Card>
      </div>
    </>
  );
}

interface CatalogDetailProps {
  readonly id: string;
}

export function CatalogDetail({ id }: CatalogDetailProps): ReactNode {
  const garment = useQuery({
    queryKey: queryKeys.wardrobe.detail(id),
    queryFn: () => api.wardrobe.getGarment(id),
  });
  return <CatalogDetailView query={garment} online={useOnlineStatus()} />;
}
