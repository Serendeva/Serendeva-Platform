import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '../button';
import { EmptyState } from '../empty-state';

describe('EmptyState', () => {
  it('renders a heading, one sentence and the action', () => {
    const html = renderToStaticMarkup(
      <EmptyState
        title="Your catalog is empty."
        description="Pieces you add in the app appear here."
        action={<Button>Open the app</Button>}
      />,
    );

    expect(html).toMatch(/<h2[^>]*>Your catalog is empty\.<\/h2>/);
    expect(html).toContain('Pieces you add in the app appear here.');
    expect(html).toContain('Open the app');
  });

  it('omits the description and action when not given, and honours the heading level', () => {
    const html = renderToStaticMarkup(<EmptyState title="Nothing yet" headingLevel="h1" />);

    expect(html).toMatch(/<h1[^>]*>Nothing yet<\/h1>/);
    expect(html).not.toContain('<p');
    expect(html).not.toContain('<button');
  });
});
