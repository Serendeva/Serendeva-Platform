import { StyleSheet } from 'react-native';
import * as reanimated from 'react-native-reanimated';
import { render, screen } from '@testing-library/react-native';
import { Skeleton, lightColours, radii } from '../../../src/design-system';

/** The block is hidden from accessibility on purpose, so queries must ask for hidden elements. */
const skeleton = () =>
  screen.getByTestId('skeleton', { includeHiddenElements: true });

const useReducedMotion = reanimated.useReducedMotion as jest.Mock<boolean, []>;

describe('Skeleton', () => {
  beforeEach(() => {
    useReducedMotion.mockReturnValue(false);
  });

  it('holds the size and shape of what it stands in for, on surfaceMuted', async () => {
    await render(<Skeleton width={120} height={80} radius="md" />);

    const style = StyleSheet.flatten(skeleton().props.style);
    expect(style).toMatchObject({
      width: 120,
      height: 80,
      borderRadius: radii.md,
      backgroundColor: lightColours.surfaceMuted,
    });
  });

  it('fills the width and uses the card radius by default', async () => {
    await render(<Skeleton height={24} />);

    const style = StyleSheet.flatten(skeleton().props.style);
    expect(style).toMatchObject({ width: '100%', borderRadius: radii.lg });
  });

  it('is hidden from screen readers; the screen that shows it says it is loading', async () => {
    await render(<Skeleton height={24} />);

    const block = skeleton();
    expect(block.props.accessibilityElementsHidden).toBe(true);
    expect(block.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('stands still under reduced motion', async () => {
    useReducedMotion.mockReturnValue(true);
    await render(<Skeleton height={24} />);

    const style = StyleSheet.flatten(skeleton().props.style);
    expect(style).not.toHaveProperty('opacity');
  });

  it('pulses otherwise', async () => {
    await render(<Skeleton height={24} />);

    const style = StyleSheet.flatten(skeleton().props.style);
    expect(style).toHaveProperty('opacity');
  });
});

describe('Skeleton with an aspect ratio', () => {
  it('follows its width, for an image frame', async () => {
    await render(<Skeleton aspectRatio={4 / 5} />);

    const style = StyleSheet.flatten(skeleton().props.style);
    expect(style).toMatchObject({ width: '100%', aspectRatio: 4 / 5 });
    expect(style.height).toBeUndefined();
  });
});
