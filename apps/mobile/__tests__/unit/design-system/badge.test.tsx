import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { Badge, fonts } from '../../../src/design-system';

describe('Badge', () => {
  it('sets its label in Inter semibold, by family rather than by weight', async () => {
    await render(<Badge label="Analysing" />);

    const style = StyleSheet.flatten(screen.getByText('Analysing').props.style);
    expect(style.fontFamily).toBe(fonts.semiBold);
    expect(style.fontWeight).toBeUndefined();
  });
});
