'use client';

import { useAvatar, useGarments, useWardrobeStats } from '@serendeva/api-client';
import type { AvatarResponse, GarmentResponse, WardrobeStatsResponse } from '@serendeva/types';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat } from '@/components/ui/stat';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableSkeleton, type TableColumn } from '@/components/ui/table';
import { ButtonLink } from '@/components/ui/button';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { api } from '@/lib/api';
import { avatarStatusView } from '@/lib/avatar-status';
import { enumLabel } from '@/lib/enum-label';
import { garmentStatusLabel } from '@/lib/status-labels';
import { viewState, type QueryResultLike } from '@/lib/view-state';
import styles from '@/styles/dashboard.module.css';
import { QueryErrorState, StaleNote } from './query-feedback';

const RECENT_COUNT = 5;
const RECENT_CAPTION = `Your ${RECENT_COUNT} most recent pieces, newest first`;
const UNAVAILABLE = '–';
const UNAVAILABLE_CAPTION = 'Not available right now';

const RECENT_COLUMNS: readonly TableColumn<GarmentResponse>[] = [
  { key: 'name', header: 'Name', rowHeader: true, cell: (g) => g.name ?? 'Untitled garment' },
  {
    key: 'category',
    header: 'Category',
    cell: (g) => (g.category ? enumLabel(g.category) : 'Unsorted'),
  },
  {
    key: 'status',
    header: 'Status',
    cell: (g) => <StatusBadge {...garmentStatusLabel(g.status)} />,
  },
];

interface DashboardOverviewViewProps {
  readonly stats: QueryResultLike<WardrobeStatsResponse>;
  readonly garments: QueryResultLike<readonly GarmentResponse[]>;
  readonly avatar: QueryResultLike<AvatarResponse>;
  readonly online: boolean;
}

function AvatarStat({
  avatar,
  online,
}: Pick<DashboardOverviewViewProps, 'avatar' | 'online'>): ReactNode {
  const view = avatarStatusView(avatar);
  if (view.kind === 'loading') return <Stat label="Avatar" variant="text" loading />;
  if (view.kind === 'status') return <Stat label="Avatar" variant="text" value={view.label} />;
  return (
    <Card>
      <h2 className={styles.cardLabel}>Avatar</h2>
      <QueryErrorState query={avatar} online={online} />
    </Card>
  );
}

function RecentGarments({
  garments,
  online,
}: Pick<DashboardOverviewViewProps, 'garments' | 'online'>): ReactNode {
  const { state } = viewState(garments);
  if (state === 'loading') {
    return <TableSkeleton caption={RECENT_CAPTION} columns={RECENT_COLUMNS} rows={RECENT_COUNT} />;
  }
  if (state === 'ready') {
    return (
      <Table
        caption={RECENT_CAPTION}
        columns={RECENT_COLUMNS}
        rows={garments.data ?? []}
        getRowKey={(g) => g.id}
      />
    );
  }
  return (
    <Card>
      {state === 'empty' ? (
        <EmptyState
          headingLevel="h3"
          title="Your wardrobe is empty"
          description="Pieces you add in the app appear here."
        />
      ) : (
        <QueryErrorState query={garments} online={online} />
      )}
    </Card>
  );
}

function Categories({
  stats,
  online,
}: Pick<DashboardOverviewViewProps, 'stats' | 'online'>): ReactNode {
  const { state } = viewState(stats, {
    isEmpty: (data) => Object.keys(data.byCategory).length === 0,
  });
  const rows = Object.entries(stats.data?.byCategory ?? {});

  return (
    <Card aria-busy={state === 'loading' || undefined}>
      <h2 className={styles.cardLabel}>Categories</h2>
      {state === 'loading' ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : null}
      {state === 'empty' ? (
        <EmptyState
          headingLevel="h3"
          title="No categories yet"
          description="Categories appear as you add pieces."
        />
      ) : null}
      {state === 'offline' || state === 'error' ? (
        <QueryErrorState query={stats} online={online} />
      ) : null}
      {state === 'ready' ? (
        <ul className={styles.categoryList}>
          {rows.map(([category, count]) => (
            <li key={category} className={styles.categoryRow}>
              <span>{enumLabel(category)}</span>
              <span className={styles.muted}>{count}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

export function DashboardOverviewView({
  stats,
  garments,
  avatar,
  online,
}: DashboardOverviewViewProps): ReactNode {
  const statsView = viewState(stats);
  const garmentsView = viewState(garments);
  const stale = statsView.stale || garmentsView.stale;
  const paused = stats.fetchStatus === 'paused' || garments.fetchStatus === 'paused';
  const readyCount = garments.data?.filter((garment) => garment.status === 'READY').length;

  return (
    <>
      <section className={styles.header}>
        <div>
          <h1>Dashboard</h1>
          <p>Your wardrobe and avatar at a glance.</p>
        </div>
        <ButtonLink href="/catalog">Open catalog</ButtonLink>
      </section>

      {stale ? <StaleNote paused={paused} /> : null}

      <section className={styles.grid} aria-label="Summary">
        <Stat
          label="Garments"
          loading={statsView.state === 'loading'}
          value={stats.data?.totalCount ?? UNAVAILABLE}
          caption={stats.data ? undefined : UNAVAILABLE_CAPTION}
        />
        <Stat
          label="Ready items"
          loading={garmentsView.state === 'loading'}
          value={readyCount ?? UNAVAILABLE}
          caption={
            readyCount === undefined ? UNAVAILABLE_CAPTION : `Among your ${RECENT_COUNT} latest`
          }
        />
        <AvatarStat avatar={avatar} online={online} />
      </section>

      <section className={styles.wideGrid}>
        <div>
          <h2 className={styles.cardLabel}>Recent garments</h2>
          <RecentGarments garments={garments} online={online} />
        </div>
        <Categories stats={stats} online={online} />
      </section>
    </>
  );
}

export function DashboardOverview(): ReactNode {
  const stats = useWardrobeStats(api);
  const garments = useGarments(api, {
    page: 1,
    pageSize: RECENT_COUNT,
    order: 'desc',
    sort: 'createdAt',
  });
  const avatar = useAvatar(api);
  return (
    <DashboardOverviewView
      stats={stats}
      garments={garments}
      avatar={avatar}
      online={useOnlineStatus()}
    />
  );
}
