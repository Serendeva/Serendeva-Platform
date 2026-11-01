import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  Button,
  COMPACT_CONTROL_HEIGHT,
  MIN_TOUCH_TARGET,
  lightColours,
  radii,
} from '../../../src/design-system';

describe('Button', () => {
  it('is a full-width-capable black button, 44 high with the 20 px radius and a white label', async () => {
    await render(<Button title="Add garment" onPress={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Add garment' });
    const style = StyleSheet.flatten(button.props.style);

    expect(style.backgroundColor).toBe(lightColours.primary);
    expect(style.minHeight).toBe(MIN_TOUCH_TARGET);
    expect(style.borderRadius).toBe(radii.lg);
    expect(button.props.hitSlop).toBeUndefined();
    expect(
      StyleSheet.flatten(screen.getByText('Add garment').props.style).color,
    ).toBe(lightColours.onPrimary);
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

  it('draws ghost as text only, in the ink colour', async () => {
    await render(
      <Button title="Not now" variant="ghost" onPress={jest.fn()} />,
    );
    const style = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Not now' }).props.style,
    );

    expect(style.backgroundColor).toBe('transparent');
    expect(style.borderWidth).toBeUndefined();
    expect(style.minHeight).toBe(MIN_TOUCH_TARGET);
    expect(
      StyleSheet.flatten(screen.getByText('Not now').props.style).color,
    ).toBe(lightColours.text);
  });

  it('draws accent as the champagne fill with black text, 44 high', async () => {
    await render(
      <Button title="Try on" variant="accent" onPress={jest.fn()} />,
    );
    const style = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Try on' }).props.style,
    );

    expect(style.backgroundColor).toBe(lightColours.accent);
    expect(style.minHeight).toBe(MIN_TOUCH_TARGET);
    expect(style.borderRadius).toBe(radii.lg);
    expect(
      StyleSheet.flatten(screen.getByText('Try on').props.style).color,
    ).toBe(lightColours.text);
  });

  it('draws danger as a ghost with error-coloured text', async () => {
    await render(
      <Button title="Delete garment" variant="danger" onPress={jest.fn()} />,
    );
    const style = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Delete garment' }).props.style,
    );

    expect(style.backgroundColor).toBe('transparent');
    expect(style.borderWidth).toBeUndefined();
    expect(
      StyleSheet.flatten(screen.getByText('Delete garment').props.style).color,
    ).toBe(lightColours.error);
  });

  it.each(['ghost', 'danger'] as const)(
    'does not press a %s button while loading',
    async variant => {
      const onPress = jest.fn();
      await render(
        <Button title="Working" variant={variant} loading onPress={onPress} />,
      );
      const button = screen.getByRole('button', { name: 'Working' });

      await fireEvent.press(button);

      expect(onPress).not.toHaveBeenCalled();
      expect(button.props.accessibilityState).toEqual(
        expect.objectContaining({ busy: true, disabled: true }),
      );
    },
  );
});
