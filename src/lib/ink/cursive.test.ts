import { describe, it, expect } from 'vitest';
import {
  applyStickSlipGuard,
  trimClickImpactAndTail,
  applySavitzkyGolay,
  fitCatmullRomSpline,
  applyDirectionalNibShading,
  straightenBaseline,
  normalizeCursiveSlant,
  beautifyCursiveStroke,
} from './cursive';
import { getFreehandStrokeOptions } from './presets';
import type { StrokeTuple } from './oneEuroFilter';

describe('Cursive signal processing', () => {
  it('clamps sudden stick-slip friction jumps while preserving direction', () => {
    const prev: StrokeTuple = [10, 10, 0.5];
    const guarded = applyStickSlipGuard(prev, 110, 10, 4);
    expect(guarded.x).toBeLessThan(30);
    expect(guarded.y).toBe(10);
    expect(guarded.stepDist).toBeLessThanOrEqual(14);
  });

  it('trims erratic click-down reversal hook and lift-off tail flick', () => {
    const pts: StrokeTuple[] = [
      [5, 5, 0.5],     // initial hook backward
      [0, 5, 0.5],     // click impact reversal
      [10, 5, 0.5],
      [20, 5, 0.5],
      [30, 5, 0.5],
      [40, 5, 0.5],
      [40, 45, 0.5],   // sudden downward lift-off flick
    ];
    const trimmed = trimClickImpactAndTail(pts);
    expect(trimmed.length).toBeLessThan(pts.length);
    expect(trimmed[0][0]).toBe(0);
    expect(trimmed[trimmed.length - 1]).toEqual([40, 5, 0.5]);
  });

  it('smooths wobble with Savitzky-Golay while keeping peak height prominent', () => {
    const loop: StrokeTuple[] = [
      [0, 20, 0.5],
      [5, 10, 0.5],
      [10, 0, 0.5], // peak
      [15, 10, 0.5],
      [20, 20, 0.5],
    ];
    const sg = applySavitzkyGolay(loop);
    expect(sg).toHaveLength(5);
    expect(sg[2][1]).toBeLessThan(5);
  });

  it('interpolates intermediate points through anchor points with Catmull-Rom', () => {
    const anchors: StrokeTuple[] = [
      [0, 0, 0.5],
      [10, 10, 0.5],
      [20, 0, 0.5],
    ];
    const fitted = fitCatmullRomSpline(anchors, 3, 0.5);
    expect(fitted.length).toBeGreaterThan(anchors.length);
    expect(fitted[0]).toEqual([0, 0, 0.5]);
    expect(fitted[fitted.length - 1]).toEqual([20, 0, 0.5]);
  });

  it('applies directional nib shading (downstrokes thicker than upstrokes)', () => {
    const upStroke: StrokeTuple[] = [
      [0, 40, 0.5],
      [5, 20, 0.5],
      [10, 0, 0.5],
    ];
    const downStroke: StrokeTuple[] = [
      [0, 0, 0.5],
      [5, 20, 0.5],
      [10, 40, 0.5],
    ];
    const upShaded = applyDirectionalNibShading(upStroke);
    const downShaded = applyDirectionalNibShading(downStroke);
    expect(downShaded[1][2]).toBeGreaterThan(upShaded[1][2]);
  });

  it('straightens mildly tilted horizontal word baselines', () => {
    // 10-degree upward/downward drift across 120px
    const tilted: StrokeTuple[] = Array.from({ length: 12 }, (_, i) => [
      i * 10,
      i * 1.8 + Math.sin(i) * 2,
      0.5,
    ]);
    const leveled = straightenBaseline(tilted);
    const firstY = leveled[0][1];
    const lastY = leveled[leveled.length - 1][1];
    expect(Math.abs(lastY - firstY)).toBeLessThan(Math.abs(tilted[11][1] - tilted[0][1]));
  });

  it('normalizes slant and runs full beautifyCursiveStroke pipeline', () => {
    const raw: StrokeTuple[] = Array.from({ length: 12 }, (_, i) => [
      i * 8 + (i % 2 === 0 ? -3 : 3),
      i % 2 === 0 ? 0 : 20,
      0.5,
    ]);
    const slanted = normalizeCursiveSlant(raw, 8);
    expect(slanted).toHaveLength(raw.length);

    const beautified = beautifyCursiveStroke(raw, {
      straighten: true,
      normalizeSlant: true,
      nibShading: true,
    });
    expect(beautified.length).toBeGreaterThan(raw.length);
  });

  it('configures cursive preset with simulatePressure=false for directional nib shading', () => {
    const opts = getFreehandStrokeOptions({
      strokeWidth: 2,
      penPreset: 'cursive',
      pathLength: 100,
      isComplete: true,
    });
    expect(opts.simulatePressure).toBe(false);
    expect(opts.thinning).toBeGreaterThan(0.3);
    expect(opts.last).toBe(true);
  });
});
