import { describe, expect, it } from 'vitest';
import { viewState, type ViewStateQuery } from './view-state';

function query(
  overrides: Partial<ViewStateQuery<readonly string[]>>,
): ViewStateQuery<readonly string[]> {
  return { status: 'pending', fetchStatus: 'fetching', data: undefined, ...overrides };
}

describe('viewState', () => {
  it('is loading while the first fetch runs', () => {
    expect(viewState(query({}))).toEqual({ state: 'loading', stale: false });
  });

  it('is offline when the first fetch is paused with nothing to show', () => {
    expect(viewState(query({ fetchStatus: 'paused' }))).toEqual({ state: 'offline', stale: false });
  });

  it('is error when the fetch failed with nothing to show', () => {
    expect(viewState(query({ status: 'error', fetchStatus: 'idle' }))).toEqual({
      state: 'error',
      stale: false,
    });
  });

  it('is empty when the data is an empty list, and ready when it has items', () => {
    expect(viewState(query({ status: 'success', fetchStatus: 'idle', data: [] }))).toEqual({
      state: 'empty',
      stale: false,
    });
    expect(viewState(query({ status: 'success', fetchStatus: 'idle', data: ['a'] }))).toEqual({
      state: 'ready',
      stale: false,
    });
  });

  it('accepts a custom emptiness check', () => {
    const result = viewState(query({ status: 'success', fetchStatus: 'idle', data: ['a'] }), {
      isEmpty: (data) => data.length < 2,
    });

    expect(result.state).toBe('empty');
  });

  it('keeps the data and flags it stale when a refetch is paused', () => {
    expect(viewState(query({ status: 'success', fetchStatus: 'paused', data: ['a'] }))).toEqual({
      state: 'ready',
      stale: true,
    });
  });

  it('never replaces data with an error after a failed refetch', () => {
    expect(viewState(query({ status: 'error', fetchStatus: 'idle', data: ['a'] }))).toEqual({
      state: 'ready',
      stale: true,
    });
  });
});
