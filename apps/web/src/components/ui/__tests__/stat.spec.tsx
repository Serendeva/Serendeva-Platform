import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Stat } from '../stat';

describe('Stat', () => {
  it('shows the label, value and caption as a term and its description', () => {
    const html = renderToStaticMarkup(
      <Stat label="Ready items" value={3} caption="Among your 5 latest" />,
    );

    expect(html).toMatch(/<dt[^>]*>Ready items<\/dt>/);
    expect(html).toMatch(/<dd[^>]*><span[^>]*>3<\/span><\/dd>/);
    expect(html).toContain('Among your 5 latest');
    expect(html).not.toContain('aria-busy');
  });

  it('shows 0 as 0 once loaded, not a skeleton', () => {
    const html = renderToStaticMarkup(<Stat label="Garments" value={0} />);

    expect(html).toMatch(/<span[^>]*>0<\/span>/);
    expect(html).not.toContain('aria-hidden');
  });

  it('shows a hidden skeleton and marks itself busy while loading', () => {
    const html = renderToStaticMarkup(<Stat label="Garments" loading />);

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('...');
  });
});
