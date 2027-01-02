'use client';

import { useCreateCatalogItem } from '@serendeva/api-client';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { useToast } from '@/components/ui/toast';
import { CATALOG_COPY } from '@/content/catalog';
import { api } from '@/lib/api';
import dashboard from '@/styles/dashboard.module.css';
import { BackToCatalogLink } from './back-to-catalog-link';
import { CatalogItemForm } from './catalog-item-form';

/** `/catalog/new`: add an item with its photo, then back to the list. */
export function CatalogNewItem(): ReactElement {
  const router = useRouter();
  const create = useCreateCatalogItem(api);
  const showToast = useToast();

  return (
    <>
      <BackToCatalogLink />
      <div className={dashboard.header}>
        <div>
          <h1>{CATALOG_COPY.newTitle}</h1>
          <p>{CATALOG_COPY.newIntro}</p>
        </div>
      </div>
      <CatalogItemForm
        submitLabel={CATALOG_COPY.addItem}
        isSaving={create.isPending}
        saveError={create.error}
        onSave={({ input, image }) => {
          // The form asks for a photo before it calls this.
          if (!image) return;
          create.mutate(
            { input, image },
            {
              onSuccess: (item) => {
                showToast({ title: CATALOG_COPY.added(item.name) });
                router.push('/catalog');
              },
            },
          );
        }}
      />
    </>
  );
}
