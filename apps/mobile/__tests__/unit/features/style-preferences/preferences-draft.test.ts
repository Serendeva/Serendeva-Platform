import {
  GARMENT_STYLE,
  MAX_DISLIKED_COLORS,
  updatePreferencesSchema,
  type PreferencesResponse,
} from '@serendeva/types';
import {
  changesFrom,
  draftFrom,
  summarize,
  toggleColour,
  toggleStyle,
} from '../../../../src/features/style-preferences/utils/preferencesDraft';

const { CASUAL, SMART_CASUAL, SPORTY, FORMAL } = GARMENT_STYLE;

function saved(
  overrides: Partial<PreferencesResponse> = {},
): PreferencesResponse {
  return {
    preferredStyles: [CASUAL, SMART_CASUAL],
    dislikedColors: ['#C0392B', '#1C1C1C'],
    updatedAt: '2026-10-23T08:00:00.000Z',
    ...overrides,
  };
}

describe('toggleStyle', () => {
  it('adds a style after the ones already chosen, and removes one that is chosen', () => {
    expect(toggleStyle([CASUAL], SPORTY)).toEqual([CASUAL, SPORTY]);
    expect(toggleStyle([CASUAL, SPORTY], CASUAL)).toEqual([SPORTY]);
  });

  it('adds nothing once eight are chosen, but still lets one go', () => {
    const all = Object.values(GARMENT_STYLE);
    expect(toggleStyle(all.slice(1), all[0] ?? CASUAL)).toHaveLength(8);
    expect(toggleStyle(all, all[0] ?? CASUAL)).toHaveLength(7);
  });
});

describe('toggleColour', () => {
  it('treats a colour in either case as the same one', () => {
    expect(toggleColour(['#C0392B'], '#c0392b')).toEqual([]);
    expect(toggleColour([], '#c0392b')).toEqual(['#C0392B']);
  });

  it('stops adding at the limit the API keeps', () => {
    const full = Array.from(
      { length: MAX_DISLIKED_COLORS },
      (_, index) => `#0000${String(index).padStart(2, '0')}`,
    );
    expect(toggleColour(full, '#FFFFFF')).toBe(full);
    expect(toggleColour(full, full[0] ?? '')).toHaveLength(
      MAX_DISLIKED_COLORS - 1,
    );
  });
});

describe('changesFrom', () => {
  it('is empty when nothing differs, so nothing is sent', () => {
    expect(changesFrom(draftFrom(saved()), saved())).toEqual({});
  });

  it('sends only the list that changed, whole', () => {
    const draft = { ...draftFrom(saved()), styles: [CASUAL, FORMAL] };
    expect(changesFrom(draft, saved())).toEqual({
      preferredStyles: [CASUAL, FORMAL],
    });
    const colours = { ...draftFrom(saved()), colours: ['#C0392B'] };
    expect(changesFrom(colours, saved())).toEqual({
      dislikedColors: ['#C0392B'],
    });
  });

  it('sends an empty list to clear one', () => {
    expect(
      changesFrom({ styles: [], colours: ['#C0392B', '#1C1C1C'] }, saved()),
    ).toEqual({ preferredStyles: [] });
  });

  it('counts a different order of styles as a change: the order is the ranking', () => {
    expect(
      changesFrom(
        { ...draftFrom(saved()), styles: [SMART_CASUAL, CASUAL] },
        saved(),
      ),
    ).toEqual({ preferredStyles: [SMART_CASUAL, CASUAL] });
  });

  it('does not count another order or case of colours as a change: it would cost a new run for nothing', () => {
    expect(
      changesFrom(
        { ...draftFrom(saved()), colours: ['#1c1c1c', '#c0392b'] },
        saved(),
      ),
    ).toEqual({});
  });

  it('sends colours upper-case, in a body the shared schema accepts', () => {
    const changes = changesFrom(
      { styles: [CASUAL, SMART_CASUAL], colours: ['#e4572e'] },
      saved(),
    );
    expect(changes).toEqual({ dislikedColors: ['#E4572E'] });
    expect(updatePreferencesSchema.safeParse(changes).success).toBe(true);
  });
});

describe('summarize', () => {
  it('says "Not set" when nothing is chosen', () => {
    expect(summarize(saved({ preferredStyles: [], dislikedColors: [] }))).toBe(
      'Not set',
    );
  });

  it('names the first two styles and counts the rest', () => {
    expect(summarize(saved({ preferredStyles: [CASUAL] }))).toBe('Casual');
    expect(summarize(saved())).toBe('Casual, Smart casual');
    expect(
      summarize(saved({ preferredStyles: [CASUAL, SMART_CASUAL, SPORTY] })),
    ).toBe('Casual, Smart casual +1');
  });

  it('falls back to the colours when there are no styles', () => {
    expect(summarize(saved({ preferredStyles: [] }))).toBe(
      '2 colours to avoid',
    );
    expect(
      summarize(saved({ preferredStyles: [], dislikedColors: ['#C0392B'] })),
    ).toBe('1 colour to avoid');
  });
});
