import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Checkbox } from '../checkbox';
import { Pagination } from '../pagination';
import { Select } from '../select';
import { TextArea } from '../text-area';

const render = (element: React.ReactElement): string => renderToStaticMarkup(element);
const controlId = (html: string, tag: string): string | undefined =>
  new RegExp(`<${tag}[^>]* id="([^"]+)"`).exec(html)?.[1];

const OPTIONS = [
  { value: 'TOP', label: 'Top' },
  { value: 'DRESS', label: 'Dress' },
] as const;

describe('Select', () => {
  it('should tie the label to a native select with its options', () => {
    const html = render(<Select label="Category" options={OPTIONS} defaultValue="DRESS" />);
    const id = controlId(html, 'select');
    expect(id).toBeTruthy();
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain('<option value="TOP">Top</option>');
    expect(html).toContain('<option value="DRESS" selected="">Dress</option>');
  });

  it('should offer an empty first choice only when a placeholder is given', () => {
    expect(render(<Select label="Style" options={OPTIONS} />)).not.toContain('value=""');
    const html = render(<Select label="Style" options={OPTIONS} placeholder="No style" />);
    expect(html).toContain('<option value="">No style</option>');
  });

  it('should let an error replace the helper and mark the control invalid', () => {
    const html = render(
      <Select label="Category" options={OPTIONS} helper="Pick one" error="Choose a category." />,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('Choose a category.');
    expect(html).not.toContain('Pick one');
  });
});

describe('TextArea', () => {
  it('should tie the label and helper to a native textarea', () => {
    const html = render(<TextArea label="Description" helper="Up to 2000 characters." />);
    const id = controlId(html, 'textarea');
    expect(html).toContain(`for="${id}"`);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toContain('Up to 2000 characters.');
  });

  it('should mark the control invalid with its error', () => {
    const html = render(<TextArea label="Description" error="Keep it under 2000 characters." />);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('Keep it under 2000 characters.');
  });
});

describe('Checkbox', () => {
  it('should be a native checkbox with its label beside it', () => {
    const html = render(<Checkbox label="In stock" defaultChecked />);
    const id = controlId(html, 'input');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked=""');
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain('In stock');
  });

  it('should describe the box with its helper text', () => {
    const html = render(<Checkbox label="In stock" helper="Shoppers see it as available." />);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(describedBy).toBeTruthy();
    expect(html).toContain(`id="${describedBy}"`);
  });
});

describe('Pagination', () => {
  const hrefFor = (page: number): string => `/catalog?page=${page}`;

  it('should say where you are and link to the pages either side', () => {
    const html = render(<Pagination page={2} totalPages={3} hrefFor={hrefFor} />);
    expect(html).toContain('aria-label="Pages"');
    expect(html).toContain('Page 2 of 3');
    expect(html).toContain('href="/catalog?page=1"');
    expect(html).toContain('href="/catalog?page=3"');
  });

  it('should turn the link off at either end instead of pointing nowhere', () => {
    const first = render(<Pagination page={1} totalPages={2} hrefFor={hrefFor} />);
    expect(first).not.toContain('href="/catalog?page=0"');
    expect(first).toMatch(/<button[^>]*disabled=""[^>]*>Previous<\/button>/);
    const last = render(<Pagination page={2} totalPages={2} hrefFor={hrefFor} />);
    expect(last).toMatch(/<button[^>]*disabled=""[^>]*>Next<\/button>/);
  });

  it('should show nothing when everything fits on one page', () => {
    expect(render(<Pagination page={1} totalPages={1} hrefFor={hrefFor} />)).toBe('');
  });
});
