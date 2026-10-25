import { UNCATEGORIZED_BUCKET, UNSTYLED_BUCKET } from '@serendeva/types';
import type { WardrobeAnalysis } from '../types';
import { CATEGORY_LABELS, STYLE_LABELS } from './labels';

/** One row of a ranked list: a name, how many pieces, and the bar's length as a share of the longest. */
export interface BarRow {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  /** 0 to 1, against the row with the most pieces. */
  readonly share: number;
}

const NOT_SORTED_LABEL = 'Not sorted yet';
const NO_STYLE_LABEL = 'No style yet';
const OTHER_LABEL = 'Other';

export function pieceCount(count: number): string {
  return count === 1 ? '1 piece' : `${count} pieces`;
}

function labelled(
  key: string,
  labels: Readonly<Record<string, string>>,
  bucket: { readonly key: string; readonly label: string },
): string {
  if (key === bucket.key) return bucket.label;
  return labels[key] ?? OTHER_LABEL;
}

/**
 * The rows of a ranked list from the API's `{ value: count }` map: most pieces first, a tie
 * ordered by name with the "not sorted" bucket after the named ones, nothing for a zero.
 */
function bars(
  counts: Readonly<Partial<Record<string, number>>>,
  labels: Readonly<Record<string, string>>,
  bucket: { readonly key: string; readonly label: string },
): BarRow[] {
  const found = Object.entries(counts).flatMap(([key, count]) =>
    count !== undefined && count > 0 ? [{ key, count }] : [],
  );
  const most = Math.max(0, ...found.map(row => row.count));
  return found
    .map(({ key, count }) => ({
      key,
      count,
      label: labelled(key, labels, bucket),
      share: count / most,
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        Number(a.key === bucket.key) - Number(b.key === bucket.key) ||
        a.label.localeCompare(b.label),
    );
}

export function categoryBars(
  byCategory: WardrobeAnalysis['byCategory'],
): BarRow[] {
  return bars(byCategory, CATEGORY_LABELS, {
    key: UNCATEGORIZED_BUCKET,
    label: NOT_SORTED_LABEL,
  });
}

export function styleBars(byStyle: WardrobeAnalysis['byStyle']): BarRow[] {
  return bars(byStyle, STYLE_LABELS, {
    key: UNSTYLED_BUCKET,
    label: NO_STYLE_LABEL,
  });
}

/** A row as one phrase for a screen reader (and the words beside the bar): "Tops, 5 pieces". */
export function barSummary(row: BarRow): string {
  return `${row.label}, ${pieceCount(row.count)}`;
}

/** What the screen is about: nothing owned, nothing ready yet, or figures worth showing. */
export function insightsView(
  analysis: Pick<WardrobeAnalysis, 'totalCount' | 'readyCount'>,
): 'empty' | 'preparing' | 'ready' {
  if (analysis.totalCount === 0) return 'empty';
  return analysis.readyCount === 0 ? 'preparing' : 'ready';
}

/** The plain lines under "Not worn lately"; a count of zero has no line. */
export function notWornLines(
  analysis: Pick<WardrobeAnalysis, 'unwornForDays30' | 'neverWornCount'>,
): string[] {
  const lines: string[] = [];
  if (analysis.unwornForDays30 > 0) {
    lines.push(`${pieceCount(analysis.unwornForDays30)} not worn in 30 days`);
  }
  if (analysis.neverWornCount > 0) {
    lines.push(`${analysis.neverWornCount} never worn`);
  }
  return lines;
}

/** Why the figures leave some pieces out; null when every piece is counted. */
export function preparingNote(
  analysis: Pick<WardrobeAnalysis, 'totalCount' | 'readyCount'>,
): string | null {
  const left = analysis.totalCount - analysis.readyCount;
  if (left <= 0) return null;
  return left === 1
    ? '1 piece is still being prepared or couldn’t be processed, so it isn’t counted.'
    : `${left} pieces are still being prepared or couldn’t be processed, so they aren’t counted.`;
}
