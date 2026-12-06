import { describe, it, expect } from 'vitest';
import {
  OneEuroFilter2D,
  shouldAcceptStrokePoint,
  simplifyStrokeRDP,
  smoothCornerPreserving,
  type StrokeTuple,
} from './oneEuroFilter';
import { getFreehandStrokeOptions } from './presets';

describe('OneEuroFilter2D', () => {
  it('passes through points unchanged when stabilizer level is off', () => {
    const filter = new OneEuroFilter2D();
    expect(filter.filter(10, 20, 100, 'off')).toEqual([10, 20]);
    expect(filter.filter(15, 25, 116, 'off')).toEqual([15, 25]);
  });

  it('dampens slow micro-jitter while preserving overall position', () => {
    const filter = new OneEuroFilter2D();
    const raw: [number, number][] = [
      [100, 100],
      [101, 103],
      [102, 97],
      [103, 102],
      [104, 98],
    ];
    const filtered = raw.map(([x, y], i) =>
      filter.filter(x, y, 1000 + i * 16, 'medium')
    );

    const maxDeviationY = Math.max(...filtered.map(([, y]) => Math.abs(y - 100)));
    expect(maxDeviationY).toBeLessThan(3);
  });

  it('tracks fast motion closely without severe lag', () => {
    const filter = new OneEuroFilter2D();
    let last: [number, number] = [0, 0];
    for (let i = 0; i <= 10; i++) {
      last = filter.filter(i * 40, i * 10, 1000 + i * 16, 'medium');
    }
    expect(last[0]).toBeGreaterThan(360);
    expect(last[1]).toBeGreaterThan(85);
  });
});

describe('Stroke distance, corner-preserving smoothing, and RDP', () => {
  it('filters out duplicate / sub-threshold jitter points', () => {
    const prev: StrokeTuple = [10, 10, 0.5];
    expect(shouldAcceptStrokePoint(undefined, 10, 10, 2)).toBe(true);
    expect(shouldAcceptStrokePoint(prev, 10.5, 10.5, 2)).toBe(false);
    expect(shouldAcceptStrokePoint(prev, 13, 10, 2)).toBe(true);
  });

  it('preserves sharp corners while smoothing curved segments', () => {
    // Sharp V-shape: corner at (50, 0) should stay intact
    const vShape: StrokeTuple[] = [
      [0, 100, 0.5],
      [25, 50, 0.5],
      [50, 0, 0.5],
      [75, 50, 0.5],
      [100, 100, 0.5],
    ];
    const smoothed = smoothCornerPreserving(vShape, 2, 42);
    expect(smoothed[2][0]).toBe(50);
    expect(smoothed[2][1]).toBe(0);
  });

  it('simplifies collinear points with RDP while preserving endpoints', () => {
    const line: StrokeTuple[] = [
      [0, 0, 0.5],
      [10, 0.1, 0.5],
      [20, -0.1, 0.5],
      [30, 0, 0.5],
    ];
    const simplified = simplifyStrokeRDP(line, 0.5);
    expect(simplified).toHaveLength(2);
    expect(simplified[0]).toEqual([0, 0, 0.5]);
    expect(simplified[1]).toEqual([30, 0, 0.5]);
  });
});

describe('getFreehandStrokeOptions', () => {
  it('disables end taper and sets last=true on completed pen/fineliner strokes', () => {
    const pen = getFreehandStrokeOptions({
      strokeWidth: 2,
      penPreset: 'pen',
      pathLength: 12,
      isComplete: true,
    });
    expect(pen.end?.taper).toBe(0);
    expect(pen.last).toBe(true);
    expect(pen.thinning).toBeLessThan(0.25);

    const fineliner = getFreehandStrokeOptions({
      strokeWidth: 2,
      penPreset: 'fineliner',
      pathLength: 12,
      isComplete: true,
    });
    expect(fineliner.simulatePressure).toBe(false);
    expect(fineliner.thinning).toBe(0);
    expect(fineliner.end?.taper).toBe(0);
  });

  it('keeps expressive taper for brush preset', () => {
    const brush = getFreehandStrokeOptions({
      strokeWidth: 3,
      penPreset: 'brush',
      pathLength: 100,
      isComplete: false,
    });
    expect(brush.last).toBe(false);
    expect(brush.thinning).toBeGreaterThan(0.3);
    expect(brush.end?.taper).toBeGreaterThan(0);
  });
});
