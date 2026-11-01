import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import Calendar from 'lucide-react-native/icons/calendar';
import Shirt from 'lucide-react-native/icons/shirt';
import Sparkles from 'lucide-react-native/icons/sparkles';
import { TabBar, lightColours } from '../../../src/design-system';

const ITEMS = [
  { key: 'wardrobe', label: 'Wardrobe', icon: Shirt },
  { key: 'outfits', label: 'Outfits', icon: Sparkles },
  { key: 'calendar', label: 'Calendar', icon: Calendar },
] as const;

async function renderBar(activeKey = 'wardrobe', onSelect = jest.fn()) {
  await render(
    <TabBar items={ITEMS} activeKey={activeKey} onSelect={onSelect} />,
  );
  return onSelect;
}

describe('TabBar', () => {
  it('shows one labelled tab per item, in order', async () => {
    await renderBar();

    expect(
      screen.getAllByRole('tab').map(tab => tab.props.accessibilityLabel),
    ).toEqual(['Wardrobe', 'Outfits', 'Calendar']);
  });

  it('marks only the open tab as selected', async () => {
    await renderBar('outfits');

    expect(
      screen.getByRole('tab', { name: 'Outfits', selected: true }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('tab', { name: 'Wardrobe', selected: false }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('tab', { name: 'Calendar', selected: false }),
    ).toBeOnTheScreen();
  });

  it('draws the open tab in ink and the others in secondary text', async () => {
    await renderBar('outfits');
    const colourOf = (label: string): unknown =>
      StyleSheet.flatten(screen.getByText(label).props.style).color;

    expect(colourOf('Outfits')).toBe(lightColours.text);
    expect(colourOf('Wardrobe')).toBe(lightColours.textSecondary);
    expect(colourOf('Calendar')).toBe(lightColours.textSecondary);
  });

  it('reports which tab was pressed', async () => {
    const onSelect = await renderBar();

    await fireEvent.press(screen.getByRole('tab', { name: 'Calendar' }));

    expect(onSelect).toHaveBeenCalledWith('calendar');
  });

  it('reports which tab was long-pressed, when asked to', async () => {
    const onLongPress = jest.fn();
    await render(
      <TabBar
        items={ITEMS}
        activeKey="wardrobe"
        onSelect={jest.fn()}
        onLongPress={onLongPress}
      />,
    );

    await fireEvent(screen.getByRole('tab', { name: 'Outfits' }), 'longPress');

    expect(onLongPress).toHaveBeenCalledWith('outfits');
  });
});
