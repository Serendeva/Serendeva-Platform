import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { Wordmark, lightColours, fonts } from '../../../src/design-system';

describe('Wordmark', () => {
  it('spells the name in capitals but is read out as the name', async () => {
    await render(<Wordmark />);

    expect(screen.getByLabelText('Séréndeva')).toHaveTextContent('SÉRÉNDEVA');
  });

  it('is Playfair SemiBold in the ink colour, tracked tighter at every size', async () => {
    for (const size of ['large', 'small'] as const) {
      await render(<Wordmark size={size} />);
      const style = StyleSheet.flatten(
        screen.getByLabelText('Séréndeva').props.style,
      );

      expect(style.fontFamily).toBe(fonts.displaySemiBold);
      expect(style.color).toBe(lightColours.text);
      // -0.05 em
      expect(style.letterSpacing).toBeCloseTo(style.fontSize * -0.05);
    }
  });

  it('is larger on the splash than at the top of a screen', async () => {
    const fontSize = (): number =>
      StyleSheet.flatten(screen.getByLabelText('Séréndeva').props.style)
        .fontSize;

    const { rerender } = await render(<Wordmark size="large" />);
    const large = fontSize();
    await rerender(<Wordmark size="small" />);

    expect(large).toBeGreaterThan(fontSize());
  });
});
