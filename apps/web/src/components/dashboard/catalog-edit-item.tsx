'use client';

import {
  ApiClientError,
  useReplaceCatalogItem,
  useVendorCatalogItem,
  type CatalogItemWrite,
} from '@serendeva/api-client';
import { useRouter } from 'next/navigation';
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { CATALOG_COPY } from '@/content/catalog';
import { api } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';
import styles from '@/styles/catalog.module.css';
import dashboard from '@/styles/dashboard.module.css';
import { BackToCatalogLink } from './back-to-catalog-link';
import { CatalogItemForm } from './catalog-item-form';
import { DeleteCatalogItemDialog } from './delete-catalog-item-dialog';

interface CatalogEditItemProps {
  readonly id: string;
}

/**
 * `/catalog/[id]`: the item's photo and every field, loaded before editing because the save
 * (`PUT`) replaces them all. Delete is here too.
 */
export function CatalogEditItem({ id }: CatalogEditItemProps): ReactElement {
  const router = useRouter();
  const item = useVendorCatalogItem(api, id);
  const replace = useReplaceCatalogItem(api, id);
  const showToast = useToast();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  // A new key starts the form again from the item read after a 409.
  const [formKey, setFormKey] = useState(0);
  const [reloadError, setReloadError] = useState<unknown>(null);

  if (item.isError && !item.data) {
    const isGone =
      item.error instanceof ApiClientError && item.error.code === 'CATALOG_ITEM_NOT_FOUND';
    return (
      <>
        <BackToCatalogLink />
        <ErrorState
          message={errorMessageFor(item.error)}
          onRetry={isGone ? undefined : () => void item.refetch()}
        />
      </>
    );
  }
  if (!item.data) {
    return (
      <div role="status">
        <span className={styles.hidden}>{CATALOG_COPY.loadingItem}</span>
        <Skeleton width="16rem" height="2.5rem" />
      </div>
    );
  }

  const handleReload = async (): Promise<void> => {
    const reloaded = await item.refetch();
    // Keep the form and the reload offer; the form shows why the read failed.
    if (reloaded.isError) {
      setReloadError(reloaded.error);
      return;
    }
    setReloadError(null);
    replace.reset();
    setFormKey((key) => key + 1);
  };

  const handleDeleted = (): void => router.push('/catalog');

  const handleSave = (write: CatalogItemWrite): void => {
    setReloadError(null);
    replace.mutate(write, {
      onSuccess: (saved) => {
        showToast({ title: CATALOG_COPY.saved(saved.name) });
        router.push('/catalog');
      },
    });
  };

  return (
    <>
      <BackToCatalogLink />
      <div className={dashboard.header}>
        <h1>{item.data.name}</h1>
        <DeleteCatalogItemDialog
          item={item.data}
          open={isDeleteOpen}
          onOpenChange={setIsDeleteOpen}
          trigger={<Button variant="danger">{CATALOG_COPY.deleteItem}</Button>}
          onDeleted={handleDeleted}
        />
      </div>
      <CatalogItemForm
        key={formKey}
        item={item.data}
        submitLabel={CATALOG_COPY.saveChanges}
        isSaving={replace.isPending}
        saveError={replace.error}
        reloadError={reloadError}
        onReload={() => void handleReload()}
        onSave={handleSave}
      />
    </>
  );
}
