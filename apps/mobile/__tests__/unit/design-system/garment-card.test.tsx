import { View } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { GarmentCard } from '../../../src/design-system';

const picture = <View testID="picture" />;

describe('GarmentCard', () => {
  it('is one button, with the picture, the name and the meta line', async () => {
    const onPress = jest.fn();
    await render(
      <GarmentCard
        name="Linen shirt"
        meta="Tops"
        image={picture}
        onPress={onPress}
      />,
    );

    await fireEvent.press(
      screen.getByRole('button', { name: 'Linen shirt, Tops' }),
    );

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByTestId('picture')).toBeOnTheScreen();
  });

  it('speaks the status and "favourite" after the name and meta', async () => {
    await render(
      <GarmentCard
        name="Linen shirt"
        meta="Tops"
        image={picture}
        status={{ label: 'Failed', tone: 'error' }}
        isFavorite
        onPress={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', {
        name: 'Linen shirt, Tops, Failed, favourite',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Failed')).toBeOnTheScreen();
  });

  it('shows the detail line only on a list row with no status', async () => {
    const { rerender } = await render(
      <GarmentCard
        name="Linen shirt"
        meta="Tops"
        image={picture}
        detail="Worn once"
        onPress={jest.fn()}
      />,
    );
    expect(screen.queryByText('Worn once')).toBeNull();

    await rerender(
      <GarmentCard
        name="Linen shirt"
        meta="Tops"
        image={picture}
        detail="Worn once"
        layout="list"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('Worn once')).toBeOnTheScreen();

    await rerender(
      <GarmentCard
        name="Linen shirt"
        meta="Tops"
        image={picture}
        detail="Worn once"
        status={{ label: 'Analysing', tone: 'neutral' }}
        layout="list"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('Analysing')).toBeOnTheScreen();
    expect(screen.queryByText('Worn once')).toBeNull();
  });
});
