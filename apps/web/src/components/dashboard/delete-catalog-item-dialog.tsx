'use client';

import { useDeleteCatalogItem } from '@serendeva/api-client';
import type { CatalogItemResponse } from '@serendeva/types';
import type { ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { CATALOG_COPY } from '@/content/catalog';
import { api } from '@/lib/api';
import { errorMessageFor } from '@/lib/error-messages';
import styles from '@/styles/catalog.module.css';

interface DeleteCatalogItemDialogProps {
  readonly item: Pick<CatalogItemResponse, 'id' | 'name'>;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** After the item is gone: the list refreshes by itself; an item page leaves. */
  readonly onDeleted: () => void;
  /** A button that opens it. Leave out when a row's menu opens it, and pass `returnFocusTo`. */
  readonly trigger?: ReactElement;
  readonly returnFocusTo?: () => HTMLElement | null;
}

/** Confirm, then delete the item for good (docs/API_REFERENCE.md, `DELETE /vendors/me/catalog/:id`). */
export function DeleteCatalogItemDialog({
  item,
  open,
  onOpenChange,
  onDeleted,
  trigger,
  returnFocusTo,
}: DeleteCatalogItemDialogProps): ReactElement {
  const remove = useDeleteCatalogItem(api);
  const showToast = useToast();

  const handleOpenChange = (isOpen: boolean): void => {
    // Closing mid-request would hide whether the item was deleted.
    if (!isOpen && remove.isPending) return;
    if (!isOpen) remove.reset();
    onOpenChange(isOpen);
  };

  const handleDelete = (): void => {
    remove.mutate(item.id, {
      onSuccess: () => {
        remove.reset();
        // Before closing: where focus returns depends on the item being gone.
        onDeleted();
        onOpenChange(false);
        showToast({ title: CATALOG_COPY.deleted(item.name) });
      },
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      trigger={trigger}
      returnFocusTo={returnFocusTo}
      title={CATALOG_COPY.deleteTitle(item.name)}
      description={CATALOG_COPY.deleteDescription}
      actions={
        <>
          <Button
            variant="secondary"
            onClick={() => handleOpenChange(false)}
            disabled={remove.isPending}
          >
            {CATALOG_COPY.cancel}
          </Button>
          <Button variant="danger" onClick={handleDelete} disabled={remove.isPending}>
            {remove.isPending ? CATALOG_COPY.deleting : CATALOG_COPY.deleteItem}
          </Button>
        </>
      }
    >
      {remove.isError ? (
        <p role="alert" className={styles.inlineError}>
          {errorMessageFor(remove.error)}
        </p>
      ) : null}
    </Dialog>
  );
}
