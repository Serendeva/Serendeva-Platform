import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '../button';
import { Dialog } from '../dialog';
import { Menu } from '../menu';
import { Tabs, type TabItem } from '../tabs';

// No DOM here: these check the server-rendered markup. Focus, Escape and arrow keys come from Radix
// and are checked in a browser on /design.
const render = (element: React.ReactElement): string => renderToStaticMarkup(element);
const noop = (): void => undefined;

describe('Dialog', () => {
  const html = render(
    <Dialog trigger={<Button>Delete avatar</Button>} title="Delete this avatar?">
      Body text
    </Dialog>,
  );

  it('should mark its trigger as opening a dialog that is closed', () => {
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('>Delete avatar</button>');
  });

  it('should keep its content out of the page until opened', () => {
    expect(html).not.toContain('Delete this avatar?');
    expect(html).not.toContain('Body text');
  });
});

describe('Menu', () => {
  const html = render(
    <Menu
      trigger={<Button>Item actions</Button>}
      items={[{ id: 'rename', label: 'Rename item', onSelect: noop }]}
    />,
  );

  it('should mark its trigger as opening a menu that is closed', () => {
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('>Item actions</button>');
  });

  it('should keep its items out of the page until opened', () => {
    expect(html).not.toContain('Rename item');
  });
});

describe('Tabs', () => {
  const items: readonly TabItem[] = [
    { id: 'details', label: 'Details', content: 'Details panel' },
    { id: 'sizes', label: 'Sizes', content: 'Sizes panel' },
  ];
  /** The label of the tab marked selected. */
  const selected = (html: string): string | undefined =>
    /<button[^>]*aria-selected="true"[^>]*>([^<]*)<\/button>/.exec(html)?.[1];

  it('should name its tab list', () => {
    const html = render(<Tabs label="Item sections" items={items} />);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Item sections"');
  });

  it('should open on the first tab and render only its panel content', () => {
    const html = render(<Tabs label="l" items={items} />);
    expect(selected(html)).toBe('Details');
    expect(html).toContain('Details panel');
    expect(html).not.toContain('Sizes panel');
  });

  it('should open on the default tab when given one', () => {
    const html = render(<Tabs label="l" items={items} defaultValue="sizes" />);
    expect(selected(html)).toBe('Sizes');
    expect(html).toContain('Sizes panel');
  });

  it('should skip a disabled first tab', () => {
    const [first, second] = items as [TabItem, TabItem];
    const html = render(<Tabs label="l" items={[{ ...first, isDisabled: true }, second]} />);
    expect(selected(html)).toBe('Sizes');
    expect(html).toContain('Sizes panel');
  });

  it('should render nothing without tabs', () => {
    expect(render(<Tabs label="l" items={[]} />)).toBe('');
  });
});
