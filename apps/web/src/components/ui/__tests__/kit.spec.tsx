import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Chip } from '../chip';
import { EmptyState } from '../empty-state';
import { ErrorState } from '../error-state';
import { Input } from '../input';
import { JobStatus } from '../job-status';
import { PrivacyNote } from '../privacy-note';
import { Skeleton } from '../skeleton';
import { Stat } from '../stat';
import { SuppressedValue } from '../suppressed-value';
import { SUPPRESSED_COPY } from '@/content/kit';

const render = (element: React.ReactElement): string => renderToStaticMarkup(element);
const noop = (): void => undefined;
const textOf = (html: string): string => html.replace(/<[^>]+>/g, '');

describe('JobStatus', () => {
  const base = { title: 'Linen shirt', message: 'Removing the background…' } as const;

  it.each(['queued', 'processing'] as const)(
    'should show an indeterminate progress bar while %s',
    (state) => {
      const html = render(<JobStatus state={state} {...base} />);
      expect(html).toContain('role="progressbar"');
      expect(html).not.toContain('aria-valuenow');
    },
  );

  it.each(['completed', 'failed'] as const)('should show no progress bar once %s', (state) => {
    expect(render(<JobStatus state={state} {...base} />)).not.toContain('role="progressbar"');
  });

  it('should announce the title and message politely as one change', () => {
    const html = render(<JobStatus state="processing" {...base} />);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('Linen shirt');
    expect(html).toContain('Removing the background…');
  });

  it('should mark the outcome with an icon as well as words, never colour alone', () => {
    expect(render(<JobStatus state="completed" {...base} />)).toContain('data-icon="check"');
    expect(render(<JobStatus state="failed" {...base} />)).toContain('data-icon="alert"');
    expect(render(<JobStatus state="processing" {...base} />)).not.toContain('data-icon');
  });

  it('should render the one action only when given', () => {
    expect(render(<JobStatus state="completed" {...base} />)).not.toContain('<button');
    const html = render(
      <JobStatus state="completed" {...base} action={{ label: 'View', onClick: noop }} />,
    );
    expect(html).toContain('>View</button>');
  });
});

describe('EmptyState', () => {
  it('should show the title and message', () => {
    const html = render(<EmptyState title="Nothing yet" message="Add your first piece." />);
    expect(html).toContain('Nothing yet');
    expect(html).toContain('Add your first piece.');
  });

  it('should render the action only when both its label and handler are given', () => {
    expect(render(<EmptyState title="t" message="m" actionLabel="Add garment" />)).not.toContain(
      '<button',
    );
    expect(
      render(<EmptyState title="t" message="m" actionLabel="Add garment" onAction={noop} />),
    ).toContain('>Add garment</button>');
  });
});

describe('ErrorState', () => {
  it('should be announced as an alert and show the message', () => {
    const html = render(<ErrorState message="We couldn't load this." />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('We couldn&#x27;t load this.');
  });

  it('should offer a retry only when there is something to retry', () => {
    expect(render(<ErrorState message="m" />)).not.toContain('<button');
    expect(render(<ErrorState message="m" onRetry={noop} />)).toContain('>Try again</button>');
    expect(render(<ErrorState message="m" onRetry={noop} retryLabel="Reload" />)).toContain(
      '>Reload</button>',
    );
  });
});

describe('Skeleton', () => {
  it('should be hidden from screen readers and take its size from props', () => {
    const html = render(<Skeleton width="10rem" height="2rem" />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('width:10rem');
    expect(html).toContain('height:2rem');
  });

  it('should follow its width with an aspect ratio when given one', () => {
    expect(render(<Skeleton aspectRatio={4 / 5} />)).toContain('aspect-ratio:0.8');
  });
});

describe('PrivacyNote', () => {
  it('should show its one line with a decorative lock', () => {
    const html = render(
      <PrivacyNote>Your photo is deleted after your avatar is made.</PrivacyNote>,
    );
    expect(html).toContain('Your photo is deleted after your avatar is made.');
    expect(html).toContain('data-icon="lock"');
    expect(html).toContain('aria-hidden="true"');
  });
});

describe('Chip', () => {
  it('should expose its selected state to assistive technology', () => {
    expect(render(<Chip label="Tops" selected onClick={noop} />)).toContain('aria-pressed="true"');
    expect(render(<Chip label="Tops" onClick={noop} />)).toContain('aria-pressed="false"');
  });

  it('should show a count after the label and support being disabled', () => {
    const html = render(<Chip label="Tops" count={12} disabled onClick={noop} />);
    expect(html).toContain('Tops');
    expect(html).toContain('12');
    expect(html).toContain('disabled');
  });
});

describe('Stat', () => {
  it('should show the label, the value and an optional change', () => {
    const html = render(<Stat label="Items viewed" value="1,204" delta="+12% this month" />);
    expect(html).toContain('Items viewed');
    expect(html).toContain('1,204');
    expect(html).toContain('+12% this month');
    expect(render(<Stat label="Items viewed" value="1,204" />)).not.toContain('this month');
  });

  it('should show words in place of a suppressed number, and never a change', () => {
    // @ts-expect-error: the type refuses a change on a suppressed value; the render must drop it too.
    const text = textOf(render(<Stat label="Clicks" isSuppressed delta="+12% this month" />));
    expect(text).toBe(`Clicks${SUPPRESSED_COPY}`);
  });
});

describe('SuppressedValue', () => {
  it('should say there is not enough data and hold no number (k-anonymity, §5.3)', () => {
    const text = textOf(render(<SuppressedValue />));
    expect(text).toBe(SUPPRESSED_COPY);
    expect(text).not.toMatch(/\d/);
  });
});

describe('Input', () => {
  it('should tie the label to the control', () => {
    const html = render(<Input label="Email" name="email" />);
    const id = /<input[^>]* id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`for="${id}"`);
  });

  it('should describe the control with its helper text', () => {
    const html = render(<Input label="Email" helper="We never share it." />);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(describedBy).toBeTruthy();
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toContain('We never share it.');
    expect(html).not.toContain('aria-invalid');
  });

  it('should let an error replace the helper and mark the control invalid', () => {
    const html = render(
      <Input label="Email" helper="We never share it." error="Enter a valid email." />,
    );
    expect(html).toContain('Enter a valid email.');
    expect(html).not.toContain('We never share it.');
    expect(html).toContain('aria-invalid="true"');
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`id="${describedBy}"`);
  });

  it('should pass native input attributes through', () => {
    const html = render(<Input label="Email" type="email" required autoComplete="email" />);
    expect(html).toContain('type="email"');
    expect(html).toContain('required');
    expect(html).toContain('autoComplete="email"');
  });
});
