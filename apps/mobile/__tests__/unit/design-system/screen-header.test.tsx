import { StyleSheet, Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  MIN_TOUCH_TARGET,
  ScreenHeader,
  lightColours,
  fonts,
  typography,
} from '../../../src/design-system';

describe('ScreenHeader', () => {
  it('sets the title as a Playfair heading', async () => {
    await render(<ScreenHeader title="Wardrobe" />);
    const title = screen.getByRole('header', { name: 'Wardrobe' });
    const style = StyleSheet.flatten(title.props.style);

    expect(style.fontFamily).toBe(fonts.displaySemiBold);
    expect(style.fontSize).toBe(typography.h1.fontSize);
    expect(style.color).toBe(lightColours.text);
  });

  it('puts a quieter body-small line beneath it, only when there is one', async () => {
    const { rerender } = await render(<ScreenHeader title="Wardrobe" />);
    expect(screen.queryByText('14 pieces')).toBeNull();

    await rerender(<ScreenHeader title="Wardrobe" subtitle="14 pieces" />);
    const style = StyleSheet.flatten(screen.getByText('14 pieces').props.style);

    expect(style.fontSize).toBe(typography.bodySmall.fontSize);
    expect(style.lineHeight).toBe(typography.bodySmall.lineHeight);
    expect(style.color).toBe(lightColours.textSecondary);
  });

  it('shows the control it is given beside the title', async () => {
    await render(<ScreenHeader title="Outfits" action={<Text>Filter</Text>} />);

    expect(screen.getByText('Filter')).toBeOnTheScreen();
  });

  describe('with a back control', () => {
    it('shows a 44 pt back button on its own row and calls onBack', async () => {
      const onBack = jest.fn();
      await render(<ScreenHeader title="Add garment" onBack={onBack} />);
      const back = screen.getByRole('button', { name: 'Back' });
      const style = StyleSheet.flatten(back.props.style);

      expect(style.minWidth).toBe(MIN_TOUCH_TARGET);
      expect(style.minHeight).toBe(MIN_TOUCH_TARGET);

      await fireEvent.press(back);
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('sets the title one step down, as title2, for a stack screen', async () => {
      await render(<ScreenHeader title="Add garment" onBack={jest.fn()} />);
      const style = StyleSheet.flatten(
        screen.getByRole('header', { name: 'Add garment' }).props.style,
      );

      expect(style.fontFamily).toBe(fonts.displaySemiBold);
      expect(style.fontSize).toBe(typography.h2.fontSize);
      expect(style.lineHeight).toBe(typography.h2.lineHeight);
    });

    it('still shows the subtitle and the action beside the title', async () => {
      await render(
        <ScreenHeader
          title="Garment"
          subtitle="Navy knit tee"
          action={<Text>Edit</Text>}
          onBack={jest.fn()}
        />,
      );

      expect(screen.getByText('Navy knit tee')).toBeOnTheScreen();
      expect(screen.getByText('Edit')).toBeOnTheScreen();
    });

    it('has no back button without onBack', async () => {
      await render(<ScreenHeader title="Wardrobe" />);

      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });
  });
});
