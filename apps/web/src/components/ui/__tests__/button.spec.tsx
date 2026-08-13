import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '../button';

describe('Button', () => {
  it('renders a non-submitting button by default', () => {
    const html = renderToStaticMarkup(<Button>Add garment</Button>);

    expect(html).toContain('type="button"');
    expect(html).toContain('Add garment');
  });
});
