import { OCCASION } from '@serendeva/types';

/** The wording for each occasion code. Anything the app does not know is humanised rather than hidden. */
const OCCASION_LABELS: Readonly<Record<string, string>> = {
  [OCCASION.DAILY]: 'Everyday',
  [OCCASION.WORK]: 'Work',
  [OCCASION.FORMAL_EVENT]: 'Formal',
  [OCCASION.CASUAL_OUTING]: 'Casual outing',
  [OCCASION.PARTY]: 'Party',
  [OCCASION.WEDDING]: 'Wedding',
  [OCCASION.INTERVIEW]: 'Interview',
  [OCCASION.DATE]: 'Date',
  [OCCASION.SPORTS]: 'Sports',
  [OCCASION.TRAVEL]: 'Travel',
};

export function occasionLabel(occasion: string): string {
  const known = OCCASION_LABELS[occasion];
  if (known) return known;
  const words = occasion.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "96%": the match is 0 to 100; null (the AI gave none) shows nothing rather than a made-up number. */
export function formatMatch(score: number | null): string | null {
  return score === null ? null : `${Math.round(score)}%`;
}
