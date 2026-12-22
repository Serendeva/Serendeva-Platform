import { useEffect, useState } from 'react';

/**
 * `value`, but only after it has stayed the same for `delayMs`: typing in a search box then
 * makes one request when the person pauses, not one per key. The wait is cancelled if the
 * screen goes away first.
 *
 * A value for which `isImmediate` is true (an emptied box) applies at once and replaces
 * whatever was waiting, so an older value cannot come back when the next one is typed inside
 * the pause. Pass a function that does not change between renders.
 */
export function useDebouncedValue<T>(
  value: T,
  delayMs: number,
  isImmediate?: (value: T) => boolean,
): T {
  const [debounced, setDebounced] = useState(value);
  const isNow = isImmediate?.(value) === true;

  if (isNow && debounced !== value) setDebounced(value);

  useEffect(() => {
    if (isNow) return undefined;
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, isNow]);

  return isNow ? value : debounced;
}
