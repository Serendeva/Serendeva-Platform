'use client';

import { useState, type ReactElement, type ReactNode } from 'react';
import styles from './data.module.css';
import { EmptyState } from './empty-state';
import { ErrorState } from './error-state';
import { ArrowDownIcon, ArrowUpIcon } from './icons';
import { Skeleton } from './skeleton';
import { nextSort, sortRows, type SortValue, type TableSort } from './table-sort';

export interface TableColumn<Row> {
  readonly id: string;
  readonly header: string;
  readonly cell: (row: Row) => ReactNode;
  /** Giving this makes the column sortable. Return `null` when a row has no value. */
  readonly sortValue?: (row: Row) => SortValue;
  /** Right-aligned with tabular figures. */
  readonly isNumeric?: boolean;
}

interface TableProps<Row> {
  /** Names the table, shown above it. */
  readonly caption: string;
  readonly columns: readonly TableColumn<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  /** The order it opens in; the column header shows it. */
  readonly defaultSort?: TableSort;
  readonly empty: { readonly title: string; readonly message: string };
  /** Replaces the rows. `message` comes from `errorMessageFor`. */
  readonly error?: { readonly message: string; readonly onRetry?: () => void };
  readonly isLoading?: boolean;
}

const LOADING_ROWS = [0, 1, 2] as const;

/** The portal's data table: sticky sortable header with empty, loading and error rows (§5.1). */
export function Table<Row>({
  caption,
  columns,
  rows,
  rowKey,
  defaultSort,
  empty,
  error,
  isLoading = false,
}: TableProps<Row>): ReactElement {
  const [chosenSort, setSort] = useState(defaultSort);
  const sortColumn = columns.find((column) => column.id === chosenSort?.columnId);
  const sort = sortColumn?.sortValue ? chosenSort : undefined;
  const sorted =
    sort && sortColumn?.sortValue ? sortRows(rows, sortColumn.sortValue, sort.direction) : rows;

  const wholeRow = (content: ReactNode): ReactElement => (
    <tr>
      <td colSpan={columns.length}>{content}</td>
    </tr>
  );

  function body(): ReactNode {
    if (error) return wholeRow(<ErrorState message={error.message} onRetry={error.onRetry} />);
    if (isLoading) {
      return LOADING_ROWS.map((row) => (
        <tr key={row}>
          {columns.map((column, index) => (
            <td key={column.id}>
              {row === 0 && index === 0 ? <span className={styles.hidden}>Loading</span> : null}
              <Skeleton height="1.25rem" />
            </td>
          ))}
        </tr>
      ));
    }
    if (sorted.length === 0) {
      return wholeRow(<EmptyState title={empty.title} message={empty.message} />);
    }
    return sorted.map((row) => (
      <tr key={rowKey(row)} className={styles.row}>
        {columns.map((column) => (
          <td key={column.id} data-numeric={column.isNumeric || undefined}>
            {column.cell(row)}
          </td>
        ))}
      </tr>
    ));
  }

  return (
    // Focusable so a keyboard can scroll a table that is wider or taller than its card.
    <div className={styles.tableCard} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.table} aria-busy={(isLoading && !error) || undefined}>
        <caption className={styles.caption}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const direction = sort?.columnId === column.id ? sort.direction : undefined;
              return (
                <th
                  key={column.id}
                  scope="col"
                  data-numeric={column.isNumeric || undefined}
                  aria-sort={direction}
                >
                  {column.sortValue ? (
                    <button
                      type="button"
                      className={styles.sortButton}
                      onClick={() => setSort(nextSort(sort, column.id))}
                    >
                      {column.header}
                      {direction === 'ascending' ? <ArrowUpIcon size={16} /> : null}
                      {direction === 'descending' ? <ArrowDownIcon size={16} /> : null}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>{body()}</tbody>
      </table>
    </div>
  );
}
