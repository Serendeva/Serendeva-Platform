import {
  AVATAR_HEIGHT_MAX_CM,
  AVATAR_HEIGHT_MIN_CM,
  parseHeightCm,
} from '../../../../src/features/body-scan/domain/entities/Avatar';

// The accepted range mirrors the API's (`AVATAR_HEIGHT_MIN_CM` / `AVATAR_HEIGHT_MAX_CM` in its avatar DTO):
// a value the device lets through must never be one the server refuses.
describe('parseHeightCm', () => {
  it('reads whole and decimal heights, with a point or a comma', () => {
    expect(parseHeightCm('172')).toBe(172);
    expect(parseHeightCm('172.5')).toBe(172.5);
    expect(parseHeightCm('172,5')).toBe(172.5);
    expect(parseHeightCm('  168 ')).toBe(168);
  });

  it('accepts exactly the range the API accepts, edges included', () => {
    expect(parseHeightCm(String(AVATAR_HEIGHT_MIN_CM))).toBe(50);
    expect(parseHeightCm(String(AVATAR_HEIGHT_MAX_CM))).toBe(250);
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['below the range', '49.9'],
    ['above the range', '250.5'],
    ['not a number', 'tall'],
    ['units typed in', '172cm'],
    ['a space inside', '17 2'],
    ['two decimal separators', '1.7.2'],
    ['a sign', '-172'],
    ['an exponent', '1e2'],
    ['too many digits', '1720'],
    ['too many decimals', '172.555'],
  ])('refuses %s', (_label, text) => {
    expect(parseHeightCm(text)).toBeNull();
  });
});
