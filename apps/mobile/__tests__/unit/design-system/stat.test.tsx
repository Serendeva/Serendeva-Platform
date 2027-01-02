import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Stat, fonts } from '../../../src/design-system';

describe('Stat', () => {
  it('is one element that reads its label and figure together', async () => {
    await render(<Stat label="Favourites" value="3" />);

    expect(screen.getByLabelText('Favourites, 3')).toBeOnTheScreen();
    expect(screen.getByText('Favourites')).toBeOnTheScreen();
    expect(screen.getByText('3')).toBeOnTheScreen();
  });

  it('reads a detail after the figure, and shows it under it', async () => {
    await render(<Stat label="Worn in 30 days" value="6" detail="of 10" />);

    expect(screen.getByLabelText('Worn in 30 days, 6 of 10')).toBeOnTheScreen();
    expect(screen.getByText('of 10')).toBeOnTheScreen();
  });

  it('sets the figure as a tabular metric in the display face, and lets a long label wrap', async () => {
    await render(<Stat label="Worn in 30 days" value="12" />);

    const figure = StyleSheet.flatten(screen.getByText('12').props.style);
    expect(figure.fontFamily).toBe(fonts.displayBold);
    expect(figure.fontVariant).toContain('tabular-nums');
    expect(
      screen.getByText('Worn in 30 days').props.numberOfLines,
    ).toBeUndefined();
  });

  it('says nothing about a detail it was not given', async () => {
    await render(<Stat label="Pieces" value="14" />);

    expect(screen.queryByText(/^of /)).toBeNull();
    expect(screen.getByLabelText('Pieces, 14')).toBeOnTheScreen();
  });

  it('keeps a long figure on one line by shrinking it, so it cannot spill out of a narrow tile', async () => {
    await render(<Stat label="Pieces" value="12345" />);

    const figure = screen.getByText('12345');
    expect(figure.props.numberOfLines).toBe(1);
    expect(figure.props.adjustsFontSizeToFit).toBe(true);
    expect(figure.props.minimumFontScale).toBeGreaterThan(0);
    expect(figure.props.minimumFontScale).toBeLessThan(1);
  });

  it('shows a dash for a figure that is not known, and says "unknown"', async () => {
    await render(<Stat label="Garments" value={null} />);

    expect(screen.getByText('—')).toBeOnTheScreen();
    expect(screen.getByLabelText('Garments, unknown')).toBeOnTheScreen();
  });

  it('is a button with the same phrase when it opens something', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<Stat label="Avatar" value="Ready" />);
    expect(screen.queryByRole('button')).toBeNull();

    await rerender(<Stat label="Avatar" value="Ready" onPress={onPress} />);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Avatar, Ready' }),
    );

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
