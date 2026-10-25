import { useEffect, useState } from 'react';

/**
 * `value`, but only after it has stayed the same for `delayMs`: typing in a search box then
 * makes one request when the person pauses, not one per key. The wait is cancelled if the
 * screen goes away first.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
