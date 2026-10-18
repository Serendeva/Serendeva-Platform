import {
  approach,
  AVATAR_HEIGHT,
  fitToView,
} from '../../../../src/features/body-scan/presentation/utils/modelFit';

describe('fitToView', () => {
  it('scales a model in metres (feet at the origin) to the viewing height, centred', () => {
    const fit = fitToView({
      min: { x: -0.3, y: 0, z: -0.15 },
      max: { x: 0.3, y: 1.75, z: 0.15 },
    });

    expect(fit.scale).toBeCloseTo(AVATAR_HEIGHT / 1.75);
    const [x, y, z] = fit.position;
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(-(1.75 / 2) * fit.scale); // centre lifted down to the origin
    expect(z).toBeCloseTo(0);
  });

  it('gives the same on-screen size to a model exported in centimetres', () => {
    const metres = fitToView({
      min: { x: -0.3, y: 0, z: 0 },
      max: { x: 0.3, y: 1.75, z: 0 },
    });
    const centimetres = fitToView({
      min: { x: -30, y: 0, z: 0 },
      max: { x: 30, y: 175, z: 0 },
    });
    expect(1.75 * metres.scale).toBeCloseTo(175 * centimetres.scale);
  });

  it('re-centres a model exported off-origin', () => {
    const fit = fitToView({
      min: { x: 10, y: 5, z: -2 },
      max: { x: 12, y: 7, z: 0 },
    });
    expect(fit.position[0]).toBeCloseTo(-11 * fit.scale);
    expect(fit.position[2]).toBeCloseTo(1 * fit.scale);
  });

  it('leaves the scale alone for a flat or empty model instead of dividing by zero', () => {
    expect(
      fitToView({ min: { x: 0, y: 1, z: 0 }, max: { x: 1, y: 1, z: 0 } }).scale,
    ).toBe(1);
    expect(
      fitToView({
        min: { x: Infinity, y: Infinity, z: Infinity },
        max: { x: -Infinity, y: -Infinity, z: -Infinity },
      }).scale,
    ).toBe(1);
  });
});

describe('approach', () => {
  it('moves part of the way and converges on the target', () => {
    let value = 0;
    for (let i = 0; i < 60; i++) value = approach(value, 1);
    expect(approach(0, 1)).toBeCloseTo(0.15);
    expect(value).toBeCloseTo(1, 3);
  });
});
