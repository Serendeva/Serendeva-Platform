import { useCallback, useMemo, useState } from 'react';
import type { Garment } from '../../../wardrobe';

/**
 * The garments chosen for a look. At most one per category: picking a second top replaces
 * the first. Items without a category yet are kept separately, one each.
 */
export function useLook(): {
  readonly look: readonly Garment[];
  readonly selectedIds: ReadonlySet<string>;
  readonly toggle: (garment: Garment) => void;
  readonly clear: () => void;
} {
  const [look, setLook] = useState<readonly Garment[]>([]);

  const toggle = useCallback((garment: Garment) => {
    setLook(current => {
      if (current.some(g => g.id === garment.id)) {
        return current.filter(g => g.id !== garment.id);
      }
      const others = garment.category
        ? current.filter(g => g.category !== garment.category)
        : current;
      return [...others, garment];
    });
  }, []);

  const clear = useCallback(() => setLook([]), []);
  const selectedIds = useMemo(() => new Set(look.map(g => g.id)), [look]);

  return { look, selectedIds, toggle, clear };
}
