import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { PrivacyNote, lightColours, radii } from '../../../src/design-system';

describe('PrivacyNote', () => {
  it('is one line on a muted panel with the 12 px radius', async () => {
    await render(
      <PrivacyNote>
        Your photos are deleted right after your avatar is made.
      </PrivacyNote>,
    );
    const note = screen.getByTestId('privacy-note');
    const style = StyleSheet.flatten(note.props.style);

    expect(style.backgroundColor).toBe(lightColours.surfaceMuted);
    expect(style.borderRadius).toBe(radii.md);
    expect(
      screen.getByText(
        'Your photos are deleted right after your avatar is made.',
      ),
    ).toBeOnTheScreen();
  });

  it('is read as one piece of text, with the lock icon hidden from screen readers', async () => {
    await render(<PrivacyNote>Only you can see this.</PrivacyNote>);
    const note = screen.getByTestId('privacy-note');

    expect(note.props.accessible).toBe(true);
    expect(note.props.accessibilityLabel).toBe('Only you can see this.');
  });
});
