import {
  formatMatch,
  occasionLabel,
} from '../../../../src/features/outfits/presentation/utils/labels';

describe('occasionLabel', () => {
  it.each([
    ['DAILY', 'Everyday'],
    ['WORK', 'Work'],
    ['FORMAL_EVENT', 'Formal'],
    ['CASUAL_OUTING', 'Casual outing'],
  ])('words %s as %s', (code, label) => {
    expect(occasionLabel(code)).toBe(label);
  });

  it('humanises a code it does not know, rather than hiding it', () => {
    expect(occasionLabel('BEACH_DAY')).toBe('Beach day');
  });
});

describe('formatMatch', () => {
  it.each([
    [95.6, '96%'],
    [92.4, '92%'],
    [0, '0%'],
    [100, '100%'],
  ])('shows %s as %s', (score, text) => {
    expect(formatMatch(score)).toBe(text);
  });

  it('shows nothing, not a made-up number, when there is no score', () => {
    expect(formatMatch(null)).toBeNull();
  });
});
