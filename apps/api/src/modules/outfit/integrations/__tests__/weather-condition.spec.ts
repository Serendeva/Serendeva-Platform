import { describe, expect, it } from 'vitest';
import { conditionFromSymbol, daytimeFromSymbol, WEATHER_CONDITION } from '../weather-condition';

describe('conditionFromSymbol', () => {
  it.each([
    ['clearsky_day', WEATHER_CONDITION.CLEAR],
    ['fair_night', WEATHER_CONDITION.CLEAR],
    ['partlycloudy_polartwilight', WEATHER_CONDITION.CLOUDS],
    ['cloudy', WEATHER_CONDITION.CLOUDS],
    ['fog', WEATHER_CONDITION.FOG],
    ['lightrain', WEATHER_CONDITION.DRIZZLE],
    ['lightrainshowers_day', WEATHER_CONDITION.DRIZZLE],
    ['rain', WEATHER_CONDITION.RAIN],
    ['heavyrainshowers_night', WEATHER_CONDITION.RAIN],
    ['sleet', WEATHER_CONDITION.RAIN],
    ['lightsleetshowers_day', WEATHER_CONDITION.RAIN],
    ['snow', WEATHER_CONDITION.SNOW],
    ['heavysnowshowers_day', WEATHER_CONDITION.SNOW],
    ['rainandthunder', WEATHER_CONDITION.THUNDERSTORM],
    ['lightrainshowersandthunder_day', WEATHER_CONDITION.THUNDERSTORM],
    ['heavysnowandthunder', WEATHER_CONDITION.THUNDERSTORM],
  ])('maps %s to %s', (symbol, condition) => {
    expect(conditionFromSymbol(symbol)).toBe(condition);
  });

  it('reports a symbol it does not know, or none, as UNKNOWN', () => {
    expect(conditionFromSymbol('volcanicash')).toBe(WEATHER_CONDITION.UNKNOWN);
    expect(conditionFromSymbol(null)).toBe(WEATHER_CONDITION.UNKNOWN);
  });

  it('uses only spellings the worker treats as wet for wet weather', () => {
    // Serendeva-AI rule_scorer.py WET_CONDITIONS: RAIN, DRIZZLE, THUNDERSTORM, SNOW
    const wet = new Set(['RAIN', 'DRIZZLE', 'THUNDERSTORM', 'SNOW']);
    for (const symbol of ['rain', 'lightrain', 'sleet', 'snow', 'rainandthunder']) {
      expect(wet.has(conditionFromSymbol(symbol))).toBe(true);
    }
    for (const symbol of ['clearsky_day', 'cloudy', 'fog']) {
      expect(wet.has(conditionFromSymbol(symbol))).toBe(false);
    }
  });
});

describe('daytimeFromSymbol', () => {
  it('reads the symbol own day and night variants, polar twilight counting as not daytime', () => {
    expect(daytimeFromSymbol('clearsky_day')).toBe(true);
    expect(daytimeFromSymbol('clearsky_night')).toBe(false);
    expect(daytimeFromSymbol('partlycloudy_polartwilight')).toBe(false);
  });

  it('has no answer for a symbol without a variant, or for none', () => {
    expect(daytimeFromSymbol('rain')).toBeNull();
    expect(daytimeFromSymbol(null)).toBeNull();
  });
});
