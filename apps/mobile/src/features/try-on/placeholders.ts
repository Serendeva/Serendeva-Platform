/**
 * What the Avatar tab shows where the design has a field the API does not provide yet
 * (DESIGN_SYSTEM.md §7.7). It says so instead of inventing a forecast. Wire it when a weather
 * source exists, or remove it, by the release candidate (2026-12-11); listed in the PROGRESS
 * placeholder ledger.
 */
export const TRY_ON_PLACEHOLDERS = {
  // placeholder: there is no weather source (no endpoint, no location permission asked)
  weather: 'Weather isn’t connected yet',
} as const;
