'use client';

import { useState, type FormEvent, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { FormErrorSummary, type FormError } from '@/components/ui/form-error-summary';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { Table, type TableColumn } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { errorMessageFor } from '@/lib/error-messages';
import styles from './design.module.css';

interface Item {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly views: number | null;
}

const ITEMS: readonly Item[] = [
  { id: '1', name: 'Wool coat', category: 'Outerwear', views: 1204 },
  { id: '2', name: 'Linen shirt', category: 'Tops', views: 87 },
  { id: '3', name: 'Silk dress', category: 'Dresses', views: null },
  { id: '4', name: 'Denim jacket', category: 'Outerwear', views: 342 },
];

const COLUMNS: readonly TableColumn<Item>[] = [
  { id: 'name', header: 'Name', cell: (item) => item.name, sortValue: (item) => item.name },
  { id: 'category', header: 'Category', cell: (item) => item.category },
  {
    id: 'views',
    header: 'Views',
    isNumeric: true,
    cell: (item) => item.views?.toLocaleString('en') ?? 'Not recorded',
    sortValue: (item) => item.views,
  },
];

const FIELDS = [
  { fieldId: 'demo-name', label: 'Item name', message: 'Enter the item name.' },
  { fieldId: 'demo-sku', label: 'Stock code', message: 'Enter the stock code.' },
  { fieldId: 'demo-price', label: 'Price', message: 'Enter the price.' },
  { fieldId: 'demo-colour', label: 'Colour', message: 'Enter the colour.' },
] as const;

const noop = (): void => undefined;
const rowKey = (item: Item): string => item.id;
const EMPTY = { title: 'No items yet', message: 'Add your first item to see it here.' };

function ToastDemo(): ReactElement {
  const showToast = useToast();
  return (
    <div className={styles.row}>
      <Button variant="secondary" onClick={() => showToast({ title: 'Item saved.' })}>
        Show toast
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          showToast({
            title: 'Item archived.',
            action: { label: 'Undo', onClick: () => showToast({ title: 'Item restored.' }) },
          })
        }
      >
        Show toast with action
      </Button>
    </div>
  );
}

/** Four empty fields: submitting shows the summary above them. */
function FormDemo(): ReactElement {
  const [errors, setErrors] = useState<readonly FormError[]>([]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setErrors(FIELDS.filter(({ fieldId }) => !data.get(fieldId)));
  };

  return (
    <form className={styles.stack} onSubmit={handleSubmit} noValidate>
      <FormErrorSummary errors={errors} />
      {FIELDS.map(({ fieldId, label }) => (
        <Input
          key={fieldId}
          id={fieldId}
          name={fieldId}
          label={label}
          error={errors.find((error) => error.fieldId === fieldId)?.message}
        />
      ))}
      <Button type="submit">Save item</Button>
    </form>
  );
}

/** Toast, Table and the form error summary in the gallery (toasts use the app's ToastProvider). */
export function DataSection(): ReactElement {
  return (
    <>
      <section className={styles.section}>
        <h2>Toast</h2>
        <ToastDemo />
      </section>

      <section className={styles.section}>
        <h2>Table</h2>
        <Table
          caption="Catalogue items"
          columns={COLUMNS}
          rows={ITEMS}
          rowKey={rowKey}
          defaultSort={{ columnId: 'name', direction: 'ascending' }}
          empty={EMPTY}
        />
        <Table
          caption="Loading"
          columns={COLUMNS}
          rows={[]}
          rowKey={rowKey}
          empty={EMPTY}
          isLoading
        />
        <Table caption="Empty" columns={COLUMNS} rows={[]} rowKey={rowKey} empty={EMPTY} />
        <Table
          caption="Failed to load"
          columns={COLUMNS}
          rows={[]}
          rowKey={rowKey}
          empty={EMPTY}
          error={{ message: errorMessageFor(undefined), onRetry: noop }}
        />
        <Pagination page={2} totalPages={3} hrefFor={(page) => `/design?page=${page}`} />
      </section>

      <section className={styles.section}>
        <h2>Form error summary</h2>
        <FormDemo />
      </section>
    </>
  );
}
