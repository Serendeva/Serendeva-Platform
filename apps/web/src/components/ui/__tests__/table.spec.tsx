import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Table, TableSkeleton, type TableColumn } from '../table';

interface Row {
  readonly id: string;
  readonly name: string;
  readonly worn: number;
}

const columns: readonly TableColumn<Row>[] = [
  { key: 'name', header: 'Name', rowHeader: true, cell: (row) => row.name },
  { key: 'worn', header: 'Worn', align: 'end', cell: (row) => row.worn },
];

const rows: readonly Row[] = [
  { id: 'a', name: 'Linen shirt', worn: 4 },
  { id: 'b', name: 'Wool coat', worn: 0 },
];

describe('Table', () => {
  it('is a labelled, focusable, scrollable region with a visible caption', () => {
    const html = renderToStaticMarkup(
      <Table
        caption="Your 20 most recent pieces"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
      />,
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Your 20 most recent pieces"');
    expect(html).toMatch(/<caption[^>]*>Your 20 most recent pieces<\/caption>/);
  });

  it('marks column headers and row headers for screen readers', () => {
    const html = renderToStaticMarkup(
      <Table caption="Pieces" columns={columns} rows={rows} getRowKey={(r) => r.id} />,
    );

    expect(html.match(/<th[^>]*scope="col"/g)).toHaveLength(2);
    expect(html.match(/<th[^>]*scope="row"[^>]*>(Linen shirt|Wool coat)<\/th>/g)).toHaveLength(2);
    expect(html.match(/<tr/g)).toHaveLength(3);
  });

  it('end-aligns number columns and keeps a zero', () => {
    const html = renderToStaticMarkup(
      <Table caption="Pieces" columns={columns} rows={rows} getRowKey={(r) => r.id} />,
    );

    expect(html).toMatch(/<td[^>]*class="[^"]*_alignEnd_[^"]*"[^>]*>0<\/td>/);
  });
});

describe('TableSkeleton', () => {
  it('has the same columns, is busy, and fills the rows with hidden placeholders', () => {
    const html = renderToStaticMarkup(
      <TableSkeleton caption="Pieces" columns={columns} rows={3} />,
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="region"');
    expect(html.match(/<th[^>]*scope="col"/g)).toHaveLength(2);
    expect(html.match(/<tr/g)).toHaveLength(4);
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(6);
    expect(html).not.toContain('Linen shirt');
  });
});
