import type { ReactNode } from 'react';
import { Skeleton } from './skeleton';
import styles from './table.module.css';

export interface TableColumnHead {
  readonly key: string;
  readonly header: string;
  /** Numbers are `end`-aligned and tabular. */
  readonly align?: 'start' | 'end';
  /** Marks the cell that names the row (usually the first), so screen readers announce it per row. */
  readonly rowHeader?: boolean;
}

export interface TableColumn<T> extends TableColumnHead {
  readonly cell: (row: T) => ReactNode;
}

interface TableProps<T> {
  /** Visible, and also the accessible name of the scrollable region. */
  readonly caption: string;
  readonly columns: readonly TableColumn<T>[];
  readonly rows: readonly T[];
  readonly getRowKey: (row: T) => string;
}

function cellClass(base: string, column: TableColumnHead): string {
  return column.align === 'end' ? `${base} ${styles.alignEnd}` : base;
}

function TableHead({ columns }: { readonly columns: readonly TableColumnHead[] }): ReactNode {
  return (
    <thead>
      <tr>
        {columns.map((column) => (
          <th key={column.key} scope="col" className={cellClass(styles.headCell ?? '', column)}>
            {column.header}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** The region is focusable so keyboard users can scroll a wide table (WCAG 2.1.1). */
function TableRegion({
  caption,
  busy,
  children,
}: {
  readonly caption: string;
  readonly busy?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label={caption}
      aria-busy={busy || undefined}
      className={styles.region}
    >
      {children}
    </div>
  );
}

/** Presentational data table: no sorting or pagination yet (W2, needs `meta` from the API client). */
export function Table<T>({ caption, columns, rows, getRowKey }: TableProps<T>): ReactNode {
  return (
    <TableRegion caption={caption}>
      <table className={styles.table}>
        <caption className={styles.caption}>{caption}</caption>
        <TableHead columns={columns} />
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)} className={styles.row}>
              {columns.map((column) =>
                column.rowHeader ? (
                  <th
                    key={column.key}
                    scope="row"
                    className={`${cellClass(styles.cell ?? '', column)} ${styles.rowHeader}`}
                  >
                    {column.cell(row)}
                  </th>
                ) : (
                  <td key={column.key} className={cellClass(styles.cell ?? '', column)}>
                    {column.cell(row)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

interface TableSkeletonProps {
  readonly caption: string;
  readonly columns: readonly TableColumnHead[];
  readonly rows?: number;
}

/** Same columns and row height as `Table`, so nothing shifts when the data arrives. */
export function TableSkeleton({ caption, columns, rows = 5 }: TableSkeletonProps): ReactNode {
  const placeholders = Array.from({ length: rows }, (_, index) => `skeleton-row-${index}`);

  return (
    <TableRegion caption={caption} busy>
      <table className={styles.table}>
        <caption className={styles.caption}>{caption}</caption>
        <TableHead columns={columns} />
        <tbody>
          {placeholders.map((rowKey) => (
            <tr key={rowKey} className={styles.row}>
              {columns.map((column) => (
                <td key={column.key} className={cellClass(styles.cell ?? '', column)}>
                  <Skeleton width={column.align === 'end' ? 'short' : 'full'} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}
