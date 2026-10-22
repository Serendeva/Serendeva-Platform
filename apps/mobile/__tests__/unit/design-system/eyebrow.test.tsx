import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { Eyebrow, lightColours, typography } from '../../../src/design-system';

describe('Eyebrow', () => {
  it('sets the text in the tracked label type, in the champagne that can be read on ivory', async () => {
    await render(<Eyebrow>Your avatar</Eyebrow>);
    const style = StyleSheet.flatten(
      screen.getByText('Your avatar').props.style,
    );

    expect(style.fontFamily).toBe(typography.label.fontFamily);
    expect(style.fontSize).toBe(typography.label.fontSize);
    expect(style.letterSpacing).toBe(typography.label.letterSpacing);
    expect(style.color).toBe(lightColours.accentText);
    expect(style.textTransform).toBeUndefined();
  });
});
