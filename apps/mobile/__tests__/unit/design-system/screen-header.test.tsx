import { StyleSheet, Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import {
  ScreenHeader,
  colours,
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
    expect(style.color).toBe(colours.text);
  });

  it('puts a quieter body-small line beneath it, only when there is one', async () => {
    const { rerender } = await render(<ScreenHeader title="Wardrobe" />);
    expect(screen.queryByText('14 pieces')).toBeNull();

    await rerender(<ScreenHeader title="Wardrobe" subtitle="14 pieces" />);
    const style = StyleSheet.flatten(screen.getByText('14 pieces').props.style);

    expect(style.fontSize).toBe(typography.bodySmall.fontSize);
    expect(style.lineHeight).toBe(typography.bodySmall.lineHeight);
    expect(style.color).toBe(colours.textSecondary);
  });

  it('shows the control it is given beside the title', async () => {
    await render(<ScreenHeader title="Outfits" action={<Text>Filter</Text>} />);

    expect(screen.getByText('Filter')).toBeOnTheScreen();
  });
});
