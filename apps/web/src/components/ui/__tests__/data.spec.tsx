import { isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormErrorSummary } from '../form-error-summary';
import { Table, type TableColumn } from '../table';
import { ToastProvider, useToast } from '../toast';

// No DOM here: these check the server-rendered markup. Clicking to sort, focus moves and toast
// timing are checked in a browser on /design.
const render = (element: React.ReactElement): string => renderToStaticMarkup(element);
const noop = (): void => undefined;

interface Row {
  readonly id: string;
  readonly name: string;
  readonly views: number;
}

const rows: readonly Row[] = [
  { id: '1', name: 'Wool coat', views: 12 },
  { id: '2', name: 'Linen shirt', views: 40 },
];

const columns: readonly TableColumn<Row>[] = [
  { id: 'name', header: 'Name', cell: (row) => row.name, sortValue: (row) => row.name },
  { id: 'views', header: 'Views', cell: (row) => row.views, isNumeric: true },
];

const base = {
  caption: 'Catalogue items',
  columns,
  rows,
  rowKey: (row: Row): string => row.id,
  empty: { title: 'No items yet', message: 'Add your first item.' },
} as const;

describe('Table', () => {
  it('should name itself and head each column', () => {
    const html = render(<Table {...base} />);
    expect(html).toMatch(/<caption[^>]*>Catalogue items<\/caption>/);
    expect(html.match(/<th [^>]*scope="col"/g)).toHaveLength(2);
  });

  it('should offer sorting only on columns that can be sorted', () => {
    const html = render(<Table {...base} />);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*>Name/);
  });

  it('should keep the given order and mark no column without a default sort', () => {
    const html = render(<Table {...base} />);
    expect(html.indexOf('Wool coat')).toBeLessThan(html.indexOf('Linen shirt'));
    expect(html).not.toContain('aria-sort');
  });

  it('should apply the default sort and say which column it is', () => {
    const html = render(
      <Table {...base} defaultSort={{ columnId: 'name', direction: 'ascending' }} />,
    );
    expect(html.indexOf('Linen shirt')).toBeLessThan(html.indexOf('Wool coat'));
    expect(html).toMatch(/<th [^>]*aria-sort="ascending"[^>]*><button[^>]*>Name/);
    expect(html).toContain('data-icon="arrow-up"');
  });

  it('should keep the given order when the default sort names no sortable column', () => {
    for (const columnId of ['missing', 'views']) {
      const html = render(<Table {...base} defaultSort={{ columnId, direction: 'ascending' }} />);
      expect(html.indexOf('Wool coat')).toBeLessThan(html.indexOf('Linen shirt'));
      expect(html).not.toContain('aria-sort');
    }
  });

  it('should mark numeric headers and cells', () => {
    expect(render(<Table {...base} />).match(/data-numeric="true"/g)).toHaveLength(3);
  });

  it('should show the empty row when there is nothing', () => {
    const html = render(<Table {...base} rows={[]} />);
    expect(html).toContain('No items yet');
    expect(html).toMatch(/<td [^>]*colSpan="2"/i);
  });

  it('should show loading placeholders instead of the empty row', () => {
    const html = render(<Table {...base} rows={[]} isLoading />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Loading');
    expect(html).not.toContain('No items yet');
  });

  it('should show the error row, with retry, instead of rows or loading', () => {
    const html = render(
      <Table {...base} isLoading error={{ message: 'Could not load items.', onRetry: noop }} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Could not load items.');
    expect(html).toContain('>Try again</button>');
    expect(html).not.toContain('Wool coat');
    expect(html).not.toContain('aria-busy="true"');
  });
});

describe('FormErrorSummary', () => {
  it('should render nothing without errors', () => {
    expect(render(<FormErrorSummary errors={[]} />)).toBe('');
  });

  it('should announce the problems and link to each field', () => {
    const html = render(
      <FormErrorSummary
        errors={[
          { fieldId: 'name', message: 'Enter a name.' },
          { fieldId: 'price', message: 'Enter a price.' },
        ]}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('data-icon="alert"');
    expect(html).toMatch(/<a [^>]*href="#name"[^>]*>Enter a name\.<\/a>/);
    expect(html).toMatch(/<a [^>]*href="#price"[^>]*>Enter a price\.<\/a>/);
  });
});

describe('FormErrorSummary with two errors on one field', () => {
  it('should keep each as its own list entry', () => {
    const tree = FormErrorSummary({
      errors: [
        { fieldId: 'price', message: 'Enter a price.' },
        { fieldId: 'price', message: 'Use numbers only.' },
      ],
    });
    // React needs a distinct key per entry, or it can drop or repeat one when the list changes.
    const keys: string[] = [];
    const visit = (node: React.ReactNode): void => {
      if (Array.isArray(node)) node.forEach(visit);
      else if (isValidElement<{ children?: React.ReactNode }>(node)) {
        if (node.type === 'li') keys.push(String(node.key));
        visit(node.props.children);
      }
    };
    visit(tree);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });
});

describe('ToastProvider', () => {
  it('should render its children and a named region for toasts', () => {
    const html = render(
      <ToastProvider>
        <p>Page content</p>
      </ToastProvider>,
    );
    expect(html).toContain('Page content');
    expect(html).toMatch(/role="region"[^>]*aria-label="Notifications/);
  });

  it('should say what is missing when used outside the provider', () => {
    function Outside(): null {
      useToast();
      return null;
    }
    expect(() => render(<Outside />)).toThrow(/ToastProvider/);
  });
});
