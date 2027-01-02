import {
  Dimensions,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  GarmentCard,
  lightColours,
  radii,
} from '../../../../src/design-system';
import { GarmentImage } from '../../../../src/features/wardrobe/components/GarmentImage';
import { WardrobeSkeleton } from '../../../../src/features/wardrobe/components/WardrobeSkeleton';
import { gridTileWidth } from '../../../../src/features/wardrobe/utils/layout';
import type { Garment } from '../../../../src/features/wardrobe/types';
import { garmentCardProps } from '../../../../src/features/wardrobe/utils/card';

const READY: Garment = {
  id: 'gar_oxford',
  name: 'Blue Oxford Shirt',
  category: 'TOP',
  style: 'SMART_CASUAL',
  primaryColor: '#4A90D9',
  processedImageUrl: null,
  thumbnailUrl: null,
  wearCount: 12,
  lastWornAt: null,
  isFavorite: false,
  status: 'READY',
};

/** The card exactly as the Wardrobe screen draws it for one garment. */
function ClothingCard({
  garment,
  onPress,
  layout,
}: {
  readonly garment: Garment;
  readonly onPress: (garment: Garment) => void;
  readonly layout?: 'grid' | 'list';
}) {
  return (
    <GarmentCard
      {...garmentCardProps(garment)}
      image={
        <GarmentImage
          garment={garment}
          shape="portrait"
          showStatusText={false}
        />
      }
      layout={layout}
      onPress={() => onPress(garment)}
    />
  );
}

describe('a wardrobe GarmentCard', () => {
  it('is one button that speaks the name and category, and opens the garment', async () => {
    const onPress = jest.fn();
    await render(<ClothingCard garment={READY} onPress={onPress} />);

    await fireEvent.press(
      screen.getByRole('button', { name: 'Blue Oxford Shirt, Tops' }),
    );

    expect(onPress).toHaveBeenCalledWith(READY);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('is a white 20 px card with the name in Inter semibold and the category beneath it', async () => {
    await render(<ClothingCard garment={READY} onPress={jest.fn()} />);

    const name = StyleSheet.flatten(
      screen.getByText('Blue Oxford Shirt').props.style,
    );
    const meta = StyleSheet.flatten(screen.getByText('Tops').props.style);
    expect(name).toMatchObject({
      fontFamily: 'Inter_600SemiBold',
      fontSize: 16,
      lineHeight: 24,
    });
    expect(meta).toMatchObject({
      fontSize: 14,
      lineHeight: 20,
      color: lightColours.textSecondary,
    });
    const button = screen.getByRole('button');
    const card = button.children[0] as unknown as {
      props: { style: unknown };
    };
    expect(StyleSheet.flatten(card.props.style as never)).toMatchObject({
      backgroundColor: lightColours.surface,
      borderRadius: radii.lg,
    });
  });

  it('shows no status for a garment that is ready', async () => {
    await render(<ClothingCard garment={READY} onPress={jest.fn()} />);

    expect(screen.queryByText('Analysing')).toBeNull();
    expect(screen.queryByText('Failed')).toBeNull();
    expect(screen.queryByText('Uploading')).toBeNull();
  });

  it.each([
    ['UPLOADING', 'Uploading'],
    ['PROCESSING', 'Analysing'],
    ['FAILED', 'Failed'],
  ] as const)(
    'flags a %s garment with a "%s" badge that is part of what is spoken',
    async (status, text) => {
      await render(
        <ClothingCard garment={{ ...READY, status }} onPress={jest.fn()} />,
      );

      expect(screen.getByText(text)).toBeOnTheScreen();
      expect(
        screen.getByRole('button', {
          name: `Blue Oxford Shirt, Tops, ${text}`,
        }),
      ).toBeOnTheScreen();
    },
  );

  it.each(['grid', 'list'] as const)(
    'says what is wrong once in the %s layout: the badge, not also a caption on the picture',
    async layout => {
      const { rerender } = await render(
        <ClothingCard
          garment={{ ...READY, status: 'PROCESSING' }}
          layout={layout}
          onPress={jest.fn()}
        />,
      );
      expect(screen.getByText('Analysing')).toBeOnTheScreen();
      expect(screen.queryByText('Analysing photo…')).toBeNull();

      await rerender(
        <ClothingCard
          garment={{ ...READY, status: 'FAILED' }}
          layout={layout}
          onPress={jest.fn()}
        />,
      );
      expect(screen.getByText('Failed')).toBeOnTheScreen();
      expect(screen.queryByText('Couldn’t process')).toBeNull();
    },
  );

  it('adds "favourite" to what is spoken for a favourite (the heart is only decoration)', async () => {
    const { rerender } = await render(
      <ClothingCard garment={READY} onPress={jest.fn()} />,
    );
    expect(
      screen.getByRole('button', { name: 'Blue Oxford Shirt, Tops' }),
    ).toBeOnTheScreen();

    await rerender(
      <ClothingCard
        garment={{ ...READY, isFavorite: true }}
        onPress={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', {
        name: 'Blue Oxford Shirt, Tops, favourite',
      }),
    ).toBeOnTheScreen();
  });

  describe('as a list row', () => {
    it('adds how often it is worn when ready', async () => {
      await render(
        <ClothingCard garment={READY} layout="list" onPress={jest.fn()} />,
      );

      expect(screen.getByText('Worn 12 times')).toBeOnTheScreen();
    });

    it('shows the status instead of the wear count when not ready', async () => {
      await render(
        <ClothingCard
          garment={{ ...READY, status: 'PROCESSING' }}
          layout="list"
          onPress={jest.fn()}
        />,
      );

      expect(screen.getByText('Analysing')).toBeOnTheScreen();
      expect(screen.queryByText('Worn 12 times')).toBeNull();
    });
  });
});

describe('WardrobeSkeleton', () => {
  it('announces the loading and holds six cards in either layout', async () => {
    const { rerender } = await render(<WardrobeSkeleton layout="grid" />);
    const bar = screen.getByLabelText('Loading your wardrobe');
    expect(bar.children).toHaveLength(6);

    await rerender(<WardrobeSkeleton layout="list" />);
    expect(
      screen.getByLabelText('Loading your wardrobe').children,
    ).toHaveLength(6);
  });

  it('gives each grid card the width the real grid gives its cards', async () => {
    await render(<WardrobeSkeleton layout="grid" />);
    const card = screen.getByLabelText('Loading your wardrobe')
      .children[0] as unknown as { props: { style: StyleProp<ViewStyle> } };
    const style = StyleSheet.flatten(card.props.style);

    expect(style?.width).toBe(gridTileWidth(Dimensions.get('window').width));
  });
});

describe('gridTileWidth', () => {
  it('fits two cards and the gaps between them inside the side padding', () => {
    // 390 wide: 24 + card + 12 + card + 24 (the 12 gap is DESIGN_SYSTEM.md §7.4)
    expect(gridTileWidth(390)).toBe(165);
  });
});
