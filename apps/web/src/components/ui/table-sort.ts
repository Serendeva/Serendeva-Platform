export type SortDirection = 'ascending' | 'descending';

export type SortValue = string | number | null;

export interface TableSort {
  readonly columnId: string;
  readonly direction: SortDirection;
}

// A fixed locale, so the server and the browser order the same rows the same way.
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** What choosing a column header does: ascending first, then the other way round. */
export function nextSort(current: TableSort | undefined, columnId: string): TableSort {
  const isFlip = current?.columnId === columnId && current.direction === 'ascending';
  return { columnId, direction: isFlip ? 'descending' : 'ascending' };
}

function isMissing(value: SortValue): boolean {
  return value === null || Number.isNaN(value);
}

function compare(a: SortValue, b: SortValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

/** A sorted copy. Rows with no value stay last either way; equal rows keep their order. */
export function sortRows<Row>(
  rows: readonly Row[],
  value: (row: Row) => SortValue,
  direction: SortDirection,
): readonly Row[] {
  const sign = direction === 'ascending' ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = value(left);
    const b = value(right);
    if (isMissing(a) || isMissing(b)) return Number(isMissing(a)) - Number(isMissing(b));
    return sign * compare(a, b);
  });
}
