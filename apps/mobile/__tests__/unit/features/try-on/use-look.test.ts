import { act, renderHook } from '@testing-library/react-native';
import { useLook } from '../../../../src/features/try-on/presentation/hooks/useLook';
import { seedGarments } from '../../../helpers/backend';

const byId = (id: string) => {
  const garment = seedGarments().find(g => g.id === id);
  if (!garment) throw new Error(`no seed garment ${id}`);
  return garment;
};

describe('useLook', () => {
  it('adds garments from different categories', async () => {
    const { result } = await renderHook(() => useLook());

    await act(() => result.current.toggle(byId('gar_oxford')));
    await act(() => result.current.toggle(byId('gar_jeans')));

    expect(result.current.look.map(g => g.id)).toEqual([
      'gar_oxford',
      'gar_jeans',
    ]);
    expect(result.current.selectedIds.has('gar_jeans')).toBe(true);
  });

  it('keeps one garment per category: a second top replaces the first', async () => {
    const { result } = await renderHook(() => useLook());

    await act(() => result.current.toggle(byId('gar_oxford')));
    await act(() => result.current.toggle(byId('gar_tee')));

    expect(result.current.look.map(g => g.id)).toEqual(['gar_tee']);
  });

  it('removes a garment when it is picked again, and clears all', async () => {
    const { result } = await renderHook(() => useLook());

    await act(() => result.current.toggle(byId('gar_oxford')));
    await act(() => result.current.toggle(byId('gar_jeans')));
    await act(() => result.current.toggle(byId('gar_oxford')));
    expect(result.current.look.map(g => g.id)).toEqual(['gar_jeans']);

    await act(() => result.current.clear());
    expect(result.current.look).toEqual([]);
  });
});
