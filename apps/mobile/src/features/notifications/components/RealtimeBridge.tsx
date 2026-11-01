import type { ReactElement } from 'react';
import { useRealtimeSync } from '../hooks/useRealtimeSync';

/** Renders nothing; keeps live events flowing into the screens while signed in. */
export function RealtimeBridge(): ReactElement | null {
  useRealtimeSync();
  return null;
}
