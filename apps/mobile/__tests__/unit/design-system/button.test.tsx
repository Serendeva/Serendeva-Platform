import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  Button,
  COMPACT_CONTROL_HEIGHT,
  MIN_TOUCH_TARGET,
  colours,
  radii,
} from '../../../src/design-system';

describe('Button', () => {
  it('is a full-width-capable black button, 44 high with the 20 px radius and a white label', async () => {
    await render(<Button title="Add garment" onPress={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Add garment' });
    const style = StyleSheet.flatten(button.props.style);

    expect(style.backgroundColor).toBe(colours.primary);
    expect(style.minHeight).toBe(MIN_TOUCH_TARGET);
    expect(style.borderRadius).toBe(radii.lg);
    expect(button.props.hitSlop).toBeUndefined();
    expect(
      StyleSheet.flatten(screen.getByText('Add garment').props.style).color,
    ).toBe(colours.onPrimary);
  });

  it('gives the small size a 44 pt touch area although it looks 36 high', async () => {
    await render(<Button title="Retry" size="sm" onPress={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Retry' });
    const { top, bottom } = button.props.hitSlop as {
      top: number;
      bottom: number;
    };

    expect(StyleSheet.flatten(button.props.style).minHeight).toBe(
      COMPACT_CONTROL_HEIGHT,
    );
    expect(COMPACT_CONTROL_HEIGHT + top + bottom).toBeGreaterThanOrEqual(
      MIN_TOUCH_TARGET,
    );
  });

  it('presses, and does not while loading', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(
      <Button title="Save" onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<Button title="Save" loading onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
