import { act, renderHook } from '@testing-library/react-native';
import { useDebouncedValue } from '../../../../src/features/wardrobe/hooks/useDebouncedValue';

describe('useDebouncedValue', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('starts with the value it is given', async () => {
    const { result } = await renderHook(() => useDebouncedValue('a', 300));
    expect(result.current).toBe('a');
  });

  it('follows a change only once it has been still for the delay', async () => {
    const { result, rerender } = await renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 300),
      { initialProps: { value: 'a' } },
    );

    await rerender({ value: 'ab' });
    await act(async () => jest.advanceTimersByTime(299));
    expect(result.current).toBe('a');

    await act(async () => jest.advanceTimersByTime(1));
    expect(result.current).toBe('ab');
  });

  it('restarts the wait on every change, so typing yields one update', async () => {
    const { result, rerender } = await renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 300),
      { initialProps: { value: '' } },
    );

    for (const typed of ['l', 'li', 'lin']) {
      await rerender({ value: typed });
      await act(async () => jest.advanceTimersByTime(200));
    }
    expect(result.current).toBe('');

    await act(async () => jest.advanceTimersByTime(300));
    expect(result.current).toBe('lin');
  });

  it('cancels a wait still running when it is unmounted', async () => {
    const clear = jest.spyOn(global, 'clearTimeout');
    const { rerender, unmount } = await renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 300),
      { initialProps: { value: 'a' } },
    );
    await rerender({ value: 'ab' });
    const clearedBefore = clear.mock.calls.length;

    await unmount();

    expect(clear.mock.calls.length).toBeGreaterThan(clearedBefore);
    clear.mockRestore();
  });
});
