import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import styles from '../ui.module.css';
import { StatusBadge } from '../status-badge';

describe('StatusBadge', () => {
  it('pairs the tone colour with an icon and the text', () => {
    const html = renderToStaticMarkup(<StatusBadge label="Ready" tone="success" />);

    expect(html).toContain(styles.badgeSuccess);
    expect(html).toContain('<svg');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('Ready');
  });

  it('gives each tone its own class, so tone is not lost under test', () => {
    const classes = (['success', 'warning', 'danger'] as const).map((tone) =>
      renderToStaticMarkup(<StatusBadge label="x" tone={tone} />),
    );

    expect(new Set(classes).size).toBe(3);
  });

  it('renders the danger and neutral tones with text too', () => {
    expect(renderToStaticMarkup(<StatusBadge label="Failed" tone="danger" />)).toContain('Failed');
    expect(renderToStaticMarkup(<StatusBadge label="Not created" tone="neutral" />)).toContain(
      'Not created',
    );
  });
});
