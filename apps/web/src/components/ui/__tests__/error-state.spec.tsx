import { ApiClientError } from '@serendeva/api-client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ErrorState } from '../error-state';

describe('ErrorState', () => {
  it('announces a mapped message with a retry button', () => {
    const html = renderToStaticMarkup(
      <ErrorState
        error={new ApiClientError('INTERNAL_ERROR', 'boom', 500)}
        onRetry={() => undefined}
      />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('Something went wrong on our side. Please try again.');
    expect(html).toContain('Try again');
  });

  it('never prints the code, status or raw message', () => {
    const html = renderToStaticMarkup(
      <ErrorState error={new ApiClientError('SOME_NEW_BACKEND_CODE', 'Prisma P2002', 418)} />,
    );

    expect(html).not.toContain('SOME_NEW_BACKEND_CODE');
    expect(html).not.toContain('418');
    expect(html).not.toContain('Prisma');
  });

  it('offers Sign in instead of a retry when the session has ended', () => {
    const html = renderToStaticMarkup(
      <ErrorState
        error={new ApiClientError('AUTH_TOKEN_EXPIRED', 'x', 401)}
        onRetry={() => undefined}
      />,
    );

    expect(html).toContain('Your session has ended. Please sign in again.');
    expect(html).toMatch(/<a[^>]*href="\/login"[^>]*>[\s\S]*Sign in/);
    expect(html).not.toContain('Try again');
  });

  it('shows the offline message when the query is paused', () => {
    const html = renderToStaticMarkup(
      <ErrorState
        error={null}
        context={{ paused: true, online: true }}
        onRetry={() => undefined}
      />,
    );

    expect(html).toContain('You&#x27;re offline.');
    expect(html).toContain('Try again');
  });

  it('has no retry button when there is nothing to retry', () => {
    const html = renderToStaticMarkup(<ErrorState error={new TypeError('Failed to fetch')} />);

    expect(html).toContain('We can&#x27;t reach Séréndeva right now.');
    expect(html).not.toContain('<button');
  });
});
