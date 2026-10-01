import type { MouseEvent, ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../button';

describe('Button', () => {
  it('renders a non-submitting button by default', () => {
    const html = renderToStaticMarkup(<Button>Add garment</Button>);

    expect(html).toContain('type="button"');
    expect(html).toContain('Add garment');
    expect(html).not.toContain('aria-busy');
  });

  it('keeps its label (and so its width and accessible name) while loading', () => {
    const html = renderToStaticMarkup(<Button loading>Sign in</Button>);

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Sign in');
    expect(html).toContain('<svg');
    expect(html).toContain('aria-hidden="true"');
  });

  it('ignores clicks while loading and stops a form submit', () => {
    const onClick = vi.fn();
    const preventDefault = vi.fn();
    const element = Button({ loading: true, onClick, children: 'Sign in' }) as ReactElement<{
      onClick: (event: MouseEvent<HTMLButtonElement>) => void;
    }>;

    element.props.onClick({ preventDefault } as unknown as MouseEvent<HTMLButtonElement>);

    expect(onClick).not.toHaveBeenCalled();
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it('passes clicks through when not loading', () => {
    const onClick = vi.fn();
    const element = Button({ onClick, children: 'Save' }) as ReactElement<{
      onClick: (event: MouseEvent<HTMLButtonElement>) => void;
    }>;

    element.props.onClick({ preventDefault: vi.fn() } as unknown as MouseEvent<HTMLButtonElement>);

    expect(onClick).toHaveBeenCalledOnce();
  });
});
