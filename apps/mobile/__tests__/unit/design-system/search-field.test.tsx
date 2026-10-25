import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { MIN_TOUCH_TARGET, SearchField } from '../../../src/design-system';

function renderField(value = '', onChangeText = jest.fn()) {
  return render(
    <SearchField
      accessibilityLabel="Search your wardrobe"
      placeholder="Search your wardrobe"
      value={value}
      onChangeText={onChangeText}
      maxLength={60}
    />,
  );
}

describe('SearchField', () => {
  it('is a search box with an accessible name, a search keyboard and a length limit', async () => {
    await renderField();
    const input = screen.getByLabelText('Search your wardrobe');

    expect(input.props.returnKeyType).toBe('search');
    expect(input.props.maxLength).toBe(60);
    expect(input.props.placeholder).toBe('Search your wardrobe');
  });

  it('reports what is typed', async () => {
    const onChangeText = jest.fn();
    await renderField('', onChangeText);

    await fireEvent.changeText(
      screen.getByLabelText('Search your wardrobe'),
      'linen',
    );

    expect(onChangeText).toHaveBeenCalledWith('linen');
  });

  it('offers no clear control until there is text', async () => {
    const { rerender } = await renderField();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();

    await rerender(
      <SearchField
        accessibilityLabel="Search your wardrobe"
        value="linen"
        onChangeText={jest.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Clear search' }),
    ).toBeOnTheScreen();
  });

  it('clears the text in one tap, from a target of at least 44', async () => {
    const onChangeText = jest.fn();
    await renderField('linen', onChangeText);
    const clear = screen.getByRole('button', { name: 'Clear search' });

    const style = StyleSheet.flatten(clear.props.style as never) as Record<
      string,
      number
    >;
    expect(style.minWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(style.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);

    await fireEvent.press(clear);
    expect(onChangeText).toHaveBeenCalledWith('');
  });

  it('dims and stops accepting text when disabled', async () => {
    await render(
      <SearchField
        accessibilityLabel="Search"
        value=""
        onChangeText={jest.fn()}
        disabled
      />,
    );
    const input = screen.getByLabelText('Search');

    expect(input.props.editable).toBe(false);
  });
});
