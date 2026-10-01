import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Skeleton } from '../skeleton';

describe('Skeleton', () => {
  it('is hidden from assistive tech and carries no text', () => {
    const html = renderToStaticMarkup(<Skeleton variant="metric" />);

    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/>[^<]+</);
  });
});
