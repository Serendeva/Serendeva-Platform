import { render, screen } from '@testing-library/react-native';
import { BarList } from '../../../../src/features/wardrobe/components/insights/BarList';
import { categoryBars } from '../../../../src/features/wardrobe/utils/insights';

describe('BarList', () => {
  it('makes each row one phrase for a screen reader, with the numbers also as text', async () => {
    await render(
      <BarList
        title="By category"
        testID="bars"
        rows={categoryBars({ TOP: 5, FOOTWEAR: 1 })}
      />,
    );

    expect(
      screen.getByRole('header', { name: 'By category' }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Tops, 5 pieces')).toBeOnTheScreen();
    expect(screen.getByLabelText('Footwear, 1 piece')).toBeOnTheScreen();
    expect(screen.getByText('Tops')).toBeOnTheScreen();
    expect(screen.getByText('5')).toBeOnTheScreen();
  });

  it('draws nothing at all when there are no rows', async () => {
    await render(<BarList title="By style" testID="bars" rows={[]} />);

    expect(screen.queryByText('By style')).toBeNull();
    expect(screen.queryByTestId('bars')).toBeNull();
  });
});
