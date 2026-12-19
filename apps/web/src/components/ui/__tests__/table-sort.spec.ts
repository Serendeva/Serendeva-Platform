import { describe, expect, it } from 'vitest';
import { nextSort, sortRows } from '../table-sort';

describe('nextSort', () => {
  it('should sort a newly chosen column ascending', () => {
    expect(nextSort(undefined, 'name')).toEqual({ columnId: 'name', direction: 'ascending' });
    expect(nextSort({ columnId: 'views', direction: 'ascending' }, 'name')).toEqual({
      columnId: 'name',
      direction: 'ascending',
    });
  });

  it('should flip the direction when the same column is chosen again', () => {
    const descending = nextSort({ columnId: 'name', direction: 'ascending' }, 'name');
    expect(descending.direction).toBe('descending');
    expect(nextSort(descending, 'name').direction).toBe('ascending');
  });
});

describe('sortRows', () => {
  const self = <T>(value: T): T => value;

  it('should order numbers by size, not by their digits', () => {
    expect(sortRows([10, 9, 100], self, 'ascending')).toEqual([9, 10, 100]);
    expect(sortRows([10, 9, 100], self, 'descending')).toEqual([100, 10, 9]);
  });

  it('should read numbers inside text as numbers', () => {
    expect(sortRows(['item 10', 'item 2'], self, 'ascending')).toEqual(['item 2', 'item 10']);
  });

  it.each(['ascending', 'descending'] as const)(
    'should keep rows with no value last when %s',
    (direction) => {
      const sorted = sortRows([null, 2, Number.NaN, 1], self, direction);
      expect(sorted.slice(0, 2).sort()).toEqual([1, 2]);
      expect(sorted.slice(2)).toEqual([null, Number.NaN]);
    },
  );

  it('should keep the given order between equal values, in both directions', () => {
    const rows = [
      { id: 'a', n: 1 },
      { id: 'b', n: 1 },
    ];
    for (const direction of ['ascending', 'descending'] as const) {
      expect(sortRows(rows, (row) => row.n, direction).map((row) => row.id)).toEqual(['a', 'b']);
    }
  });

  it('should not change the rows it was given', () => {
    const rows = [2, 1];
    sortRows(rows, self, 'ascending');
    expect(rows).toEqual([2, 1]);
  });
});
