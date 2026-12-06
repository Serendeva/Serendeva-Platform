/**
 * The `condition` the worker reads (`outfit:recommend`, CONTRACTS_AND_EVENTS.md §3.7). The contract
 * leaves it free text; the worker's rule scorer treats RAIN, DRIZZLE, THUNDERSTORM and SNOW as wet
 * (Serendeva-AI `fim/adapters/rule_based/rule_scorer.py`), so those four spellings are fixed here.
 */
export const WEATHER_CONDITION = {
  CLEAR: 'CLEAR',
  CLOUDS: 'CLOUDS',
  FOG: 'FOG',
  DRIZZLE: 'DRIZZLE',
  RAIN: 'RAIN',
  SNOW: 'SNOW',
  THUNDERSTORM: 'THUNDERSTORM',
  /** A symbol this code does not know: the temperature is still sent, and the worker treats it as dry. */
  UNKNOWN: 'UNKNOWN',
} as const;
export type WeatherCondition = (typeof WEATHER_CONDITION)[keyof typeof WEATHER_CONDITION];

/** `_day`, `_night` and `_polartwilight` are MET Norway's time-of-day variants of one symbol. */
const TIME_OF_DAY_SUFFIX = /_(day|night|polartwilight)$/;

/**
 * Maps a MET Norway `symbol_code` (for example `lightrainshowersandthunder_day`) to a condition.
 * Thunder wins over everything, then snow, then sleet (wet, so RAIN), then rain; light rain, with or
 * without showers, is DRIZZLE.
 */
export function conditionFromSymbol(symbolCode: string | null): WeatherCondition {
  if (symbolCode === null) return WEATHER_CONDITION.UNKNOWN;
  const symbol = symbolCode.replace(TIME_OF_DAY_SUFFIX, '');
  if (symbol.includes('thunder')) return WEATHER_CONDITION.THUNDERSTORM;
  if (symbol.includes('snow')) return WEATHER_CONDITION.SNOW;
  if (symbol.includes('sleet')) return WEATHER_CONDITION.RAIN;
  if (symbol.startsWith('lightrain')) return WEATHER_CONDITION.DRIZZLE;
  if (symbol.includes('rain')) return WEATHER_CONDITION.RAIN;
  if (symbol === 'fog') return WEATHER_CONDITION.FOG;
  if (symbol === 'clearsky' || symbol === 'fair') return WEATHER_CONDITION.CLEAR;
  if (symbol === 'partlycloudy' || symbol === 'cloudy') return WEATHER_CONDITION.CLOUDS;
  return WEATHER_CONDITION.UNKNOWN;
}

/**
 * The symbol's own day/night variant when it has one (`_day` is true; `_night` and `_polartwilight`
 * are false), otherwise null: most symbols (rain, fog, cloudy) carry no suffix.
 */
export function daytimeFromSymbol(symbolCode: string | null): boolean | null {
  const suffix = symbolCode === null ? null : TIME_OF_DAY_SUFFIX.exec(symbolCode)?.[1];
  if (suffix === undefined || suffix === null) return null;
  return suffix === 'day';
}
