'use client';

import { useGarments } from '@serendeva/api-client';
import type { GarmentResponse } from '@serendeva/types';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableSkeleton, type TableColumn } from '@/components/ui/table';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { api } from '@/lib/api';
import { enumLabel } from '@/lib/enum-label';
import { garmentStatusLabel } from '@/lib/status-labels';
import { viewState, type QueryResultLike } from '@/lib/view-state';
import { QueryErrorState, StaleNote } from './query-feedback';

const CAPTION = 'Your 20 most recent pieces';

const COLUMNS: readonly TableColumn<GarmentResponse>[] = [
  {
    key: 'name',
    header: 'Name',
    rowHeader: true,
    cell: (garment) => (
      <Link href={`/catalog/${garment.id}`}>{garment.name ?? 'Untitled garment'}</Link>
    ),
  },
  {
    key: 'style',
    header: 'Style',
    cell: (garment) => (garment.style ? enumLabel(garment.style) : 'Unstyled'),
  },
  { key: 'favourite', header: 'Favourite', cell: (garment) => (garment.isFavorite ? 'Yes' : 'No') },
  {
    key: 'status',
    header: 'Status',
    cell: (garment) => <StatusBadge {...garmentStatusLabel(garment.status)} />,
  },
];

interface CatalogListViewProps {
  readonly query: QueryResultLike<readonly GarmentResponse[]>;
  readonly online: boolean;
}

export function CatalogListView({ query, online }: CatalogListViewProps): ReactNode {
  const { state, stale } = viewState(query);

  if (state === 'loading') return <TableSkeleton caption={CAPTION} columns={COLUMNS} />;
  if (state === 'offline' || state === 'error') {
    return (
      <Card>
        <QueryErrorState query={query} online={online} />
      </Card>
    );
  }
  if (state === 'empty') {
    return (
      <Card>
        <EmptyState
          title="Your catalog is empty"
          description="Pieces you add in the app appear here."
        />
      </Card>
    );
  }

  return (
    <>
      {stale ? <StaleNote paused={query.fetchStatus === 'paused'} /> : null}
      <Table
        caption={CAPTION}
        columns={COLUMNS}
        rows={query.data ?? []}
        getRowKey={(garment) => garment.id}
      />
    </>
  );
}

export function CatalogList(): ReactNode {
  const garments = useGarments(api, { page: 1, pageSize: 20, order: 'desc', sort: 'createdAt' });
  return <CatalogListView query={garments} online={useOnlineStatus()} />;
}
