import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { LucideIcon } from 'lucide-react-native';
import {
  Chip,
  COMPACT_CONTROL_HEIGHT,
  MIN_TOUCH_TARGET,
  lightColours,
} from '../../../src/design-system';

function styleOf(element: { props: { style?: unknown } }) {
  return StyleSheet.flatten(element.props.style as never) as Record<
    string,
    unknown
  >;
}

describe('Chip', () => {
  it('is a white pill with a hairline border at rest and an ink pill with a white label when selected', async () => {
    const { rerender } = await render(
      <Chip label="Tops" onPress={jest.fn()} />,
    );
    const rest = styleOf(screen.getByRole('button', { name: 'Tops' }));
    expect(rest.backgroundColor).toBe(lightColours.surface);
    expect(rest.borderColor).toBe(lightColours.border);
    expect(styleOf(screen.getByText('Tops')).color).toBe(lightColours.text);

    await rerender(<Chip label="Tops" selected onPress={jest.fn()} />);
    const selected = styleOf(screen.getByRole('button', { name: 'Tops' }));
    expect(selected.backgroundColor).toBe(lightColours.primary);
    expect(styleOf(screen.getByText('Tops')).color).toBe(
      lightColours.onPrimary,
    );
  });

  it('looks 36 high but takes touches over the 44 minimum', async () => {
    await render(<Chip label="Tops" onPress={jest.fn()} />);
    const chip = screen.getByRole('button', { name: 'Tops' });

    const { top, bottom } = chip.props.hitSlop as {
      top: number;
      bottom: number;
    };
    expect(styleOf(chip).minHeight).toBe(COMPACT_CONTROL_HEIGHT);
    expect(COMPACT_CONTROL_HEIGHT + top + bottom).toBeGreaterThanOrEqual(
      MIN_TOUCH_TARGET,
    );
  });

  it('adds its count to the spoken name and tells a screen reader whether it is selected', async () => {
    await render(
      <Chip
        label="Tops"
        count={4}
        selected
        accessibilityRole="tab"
        onPress={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('tab', { name: 'Tops, 4', selected: true }),
    ).toBeOnTheScreen();
  });

  it('draws an icon before the label in the label colour, without changing the spoken name', async () => {
    const onPress = jest.fn();
    // Records the props the chip hands the icon, which is all a Lucide icon takes.
    const Icon = jest.fn(() => null);
    const icon = Icon as unknown as LucideIcon;
    const lastColour = (): unknown =>
      (Icon.mock.calls.at(-1) as unknown as [{ color: string }])[0].color;
    const { rerender } = await render(
      <Chip label="Favourites" icon={icon} onPress={onPress} />,
    );

    expect(lastColour()).toBe(lightColours.text);
    await fireEvent.press(screen.getByRole('button', { name: 'Favourites' }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(
      <Chip label="Favourites" icon={icon} selected onPress={onPress} />,
    );
    expect(lastColour()).toBe(lightColours.onPrimary);
  });
  it('announces disabled state and ignores presses until enabled', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(
      <Chip label="Tops" disabled onPress={onPress} />,
    );
    expect(screen.getByRole('button', { name: 'Tops' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Tops' }));
    expect(onPress).not.toHaveBeenCalled();
    await rerender(<Chip label="Tops" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Tops' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('lets a screen give it a fuller spoken name than its label', async () => {
    await render(
      <Chip
        label="Newest"
        accessibilityLabel="Sort: Newest"
        count={2}
        onPress={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Sort: Newest' }),
    ).toBeOnTheScreen();
  });
});
