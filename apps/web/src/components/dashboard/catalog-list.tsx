'use client';

import { ApiClientError, useVendorCatalog } from '@serendeva/api-client';
import { MAX_PAGE, type CatalogItemResponse } from '@serendeva/types';
import { formatMoney } from '@serendeva/utils';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Menu } from '@/components/ui/menu';
import { Pagination } from '@/components/ui/pagination';
import { Table, type TableColumn } from '@/components/ui/table';
import { CATALOG_COPY, CATEGORY_LABELS } from '@/content/catalog';
import { api } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';
import { CatalogThumb } from './catalog-thumb';
import { DeleteCatalogItemDialog } from './delete-catalog-item-dialog';

export const CATALOG_PAGE_SIZE = 20;

export const catalogItemHref = (id: string): string => `/catalog/${encodeURIComponent(id)}`;
const pageHref = (page: number): string => (page <= 1 ? '/catalog' : `/catalog?page=${page}`);
const actionsId = (id: string): string => `catalog-actions-${id}`;

/** The page in the URL (`?page=2`); anything the API would refuse means page 1. */
export function pageFromQuery(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1;
}

function listErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError && error.code === 'FORBIDDEN') return CATALOG_COPY.notAVendor;
  return errorMessageFor(error);
}

interface CatalogListProps {
  /** `?page` from the URL, as written there; null when there is none. */
  readonly pageParam: string | null;
}

/**
 * The vendor's own catalog (BL-142), from `GET /vendors/me/catalog`, never the shopper wardrobe.
 * Newest first, 20 a page, the page in the URL. Each row's menu edits or deletes the item.
 */
export function CatalogList({ pageParam }: CatalogListProps): ReactElement {
  const router = useRouter();
  const page = pageFromQuery(pageParam);
  const catalog = useVendorCatalog(api, { page, pageSize: CATALOG_PAGE_SIZE });
  const [deleteTarget, setDeleteTarget] = useState<CatalogItemResponse | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const isDeletedRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const totalPages = catalog.data?.pagination.totalPages ?? 1;
  const isPastEnd = catalog.data !== undefined && page > totalPages;

  // Past the last page, e.g. once its only item is deleted: go to the last page that has items.
  useEffect(() => {
    if (isPastEnd) router.replace(pageHref(totalPages));
  }, [isPastEnd, totalPages, router]);

  const handleDeleteChosen = (item: CatalogItemResponse): void => {
    isDeletedRef.current = false;
    setDeleteTarget(item);
    setIsDeleteOpen(true);
  };

  const handleDeleted = (): void => {
    isDeletedRef.current = true;
  };

  // Back to the row's menu button, or, once the row is gone, to the table.
  const returnFocus = (): HTMLElement | null =>
    isDeletedRef.current || !deleteTarget
      ? (listRef.current?.querySelector<HTMLElement>('[role="region"]') ?? null)
      : document.getElementById(actionsId(deleteTarget.id));

  const columns: readonly TableColumn<CatalogItemResponse>[] = [
    {
      id: 'photo',
      header: CATALOG_COPY.columns.photo,
      cell: (item) => <CatalogThumb url={item.imageUrl} />,
    },
    {
      id: 'name',
      header: CATALOG_COPY.columns.name,
      cell: (item) => <Link href={catalogItemHref(item.id)}>{item.name}</Link>,
    },
    {
      id: 'category',
      header: CATALOG_COPY.columns.category,
      cell: (item) => CATEGORY_LABELS[item.category],
    },
    {
      id: 'price',
      header: CATALOG_COPY.columns.price,
      isNumeric: true,
      cell: (item) => formatMoney(item.price, item.currency),
    },
    {
      id: 'stock',
      header: CATALOG_COPY.columns.stock,
      cell: (item) => (
        <Badge tone={item.inStock ? 'success' : 'warning'}>
          {item.inStock ? CATALOG_COPY.inStock : CATALOG_COPY.outOfStock}
        </Badge>
      ),
    },
    {
      id: 'status',
      header: CATALOG_COPY.columns.status,
      cell: (item) =>
        item.isActive ? (
          <Badge>{CATALOG_COPY.live}</Badge>
        ) : (
          <Badge tone="danger">{CATALOG_COPY.hidden}</Badge>
        ),
    },
    {
      id: 'actions',
      header: CATALOG_COPY.columns.actions,
      cell: (item) => (
        <Menu
          trigger={
            <Button
              id={actionsId(item.id)}
              variant="ghost"
              size="sm"
              aria-label={CATALOG_COPY.actionsFor(item.name)}
            >
              {CATALOG_COPY.columns.actions}
            </Button>
          }
          items={[
            {
              id: 'edit',
              label: CATALOG_COPY.edit,
              onSelect: () => router.push(catalogItemHref(item.id)),
            },
            {
              id: 'delete',
              label: CATALOG_COPY.delete,
              isDestructive: true,
              onSelect: () => handleDeleteChosen(item),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div ref={listRef}>
      <Table
        caption={CATALOG_COPY.tableCaption}
        columns={columns}
        rows={catalog.data?.items ?? []}
        rowKey={(item) => item.id}
        empty={{ title: CATALOG_COPY.emptyTitle, message: CATALOG_COPY.emptyMessage }}
        error={
          catalog.isError && !catalog.data
            ? { message: listErrorMessage(catalog.error), onRetry: () => void catalog.refetch() }
            : undefined
        }
        // While moving back from a page past the end, keep loading rather than say it is empty.
        isLoading={catalog.isPending || isPastEnd}
      />
      <Pagination page={page} totalPages={totalPages} hrefFor={pageHref} />
      {deleteTarget ? (
        <DeleteCatalogItemDialog
          item={deleteTarget}
          open={isDeleteOpen}
          onOpenChange={setIsDeleteOpen}
          onDeleted={handleDeleted}
          returnFocusTo={returnFocus}
        />
      ) : null}
    </div>
  );
}
