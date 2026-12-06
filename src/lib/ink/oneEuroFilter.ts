export type StabilizerLevel = 'off' | 'light' | 'medium' | 'strong';

export interface OneEuroConfig {
  minCutoff: number;
  beta: number;
  dCutoff: number;
}

export const STABILIZER_CONFIGS: Record<Exclude<StabilizerLevel, 'off'>, OneEuroConfig> = {
  light: { minCutoff: 2.2, beta: 0.08, dCutoff: 1.0 },
  medium: { minCutoff: 1.4, beta: 0.04, dCutoff: 1.0 },
  strong: { minCutoff: 0.85, beta: 0.02, dCutoff: 1.0 },
};

function smoothingFactor(dtSec: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * dtSec;
  return r / (r + 1);
}

function exponentialSmooth(alpha: number, current: number, prev: number): number {
  return alpha * current + (1 - alpha) * prev;
}

/**
 * 1D One-Euro adaptive low-pass filter (Casiez et al., CHI 2012).
 * Heavily smooths slow jitter while keeping fast sweeps responsive with minimal lag.
 */
class OneEuroFilter1D {
  private prevRaw: number | null = null;
  private prevFiltered: number | null = null;
  private prevDeriv = 0;

  reset() {
    this.prevRaw = null;
    this.prevFiltered = null;
    this.prevDeriv = 0;
  }

  filter(value: number, dtSec: number, cfg: OneEuroConfig): number {
    if (this.prevRaw === null || this.prevFiltered === null) {
      this.prevRaw = value;
      this.prevFiltered = value;
      this.prevDeriv = 0;
      return value;
    }

    const safeDt = Math.max(1 / 240, Math.min(0.1, dtSec));
    const rawDeriv = (value - this.prevRaw) / safeDt;
    const alphaD = smoothingFactor(safeDt, cfg.dCutoff);
    const filteredDeriv = exponentialSmooth(alphaD, rawDeriv, this.prevDeriv);

    const cutoff = cfg.minCutoff + cfg.beta * Math.abs(filteredDeriv);
    const alpha = smoothingFactor(safeDt, cutoff);
    const filtered = exponentialSmooth(alpha, value, this.prevFiltered);

    this.prevRaw = value;
    this.prevFiltered = filtered;
    this.prevDeriv = filteredDeriv;
    return filtered;
  }
}

/**
 * 2D One-Euro pointer stabilizer for mouse and trackpad handwriting.
 */
export class OneEuroFilter2D {
  private xFilter = new OneEuroFilter1D();
  private yFilter = new OneEuroFilter1D();
  private lastTimestampMs: number | null = null;

  reset() {
    this.xFilter.reset();
    this.yFilter.reset();
    this.lastTimestampMs = null;
  }

  filter(
    x: number,
    y: number,
    timestampMs: number,
    level: StabilizerLevel
  ): [number, number] {
    if (level === 'off') {
      return [x, y];
    }

    const cfg = STABILIZER_CONFIGS[level];
    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = timestampMs;
      return [
        this.xFilter.filter(x, 1 / 60, cfg),
        this.yFilter.filter(y, 1 / 60, cfg),
      ];
    }

    const dtSec = Math.max(0.001, (timestampMs - this.lastTimestampMs) / 1000);
    this.lastTimestampMs = timestampMs;

    return [
      this.xFilter.filter(x, dtSec, cfg),
      this.yFilter.filter(y, dtSec, cfg),
    ];
  }
}

export type StrokeTuple = [number, number, number];

/**
 * Returns true if the new point is far enough from the previous accepted point
 * to avoid stationary micro-jitter clusters.
 */
export function shouldAcceptStrokePoint(
  prev: StrokeTuple | undefined,
  nextX: number,
  nextY: number,
  minDistance: number
): boolean {
  if (!prev) return true;
  return Math.hypot(nextX - prev[0], nextY - prev[1]) >= minDistance;
}

/**
 * Smooths curved stroke segments while preserving sharp letter corners (e.g., A, M, W, k, z).
 */
export function smoothCornerPreserving(
  points: StrokeTuple[],
  iterations = 1,
  cornerAngleDeg = 42
): StrokeTuple[] {
  if (points.length < 3 || iterations <= 0) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const cornerCosThreshold = Math.cos((cornerAngleDeg * Math.PI) / 180);
  let current: StrokeTuple[] = points.map((p) => [p[0], p[1], p[2]]);

  for (let iter = 0; iter < iterations; iter++) {
    const next: StrokeTuple[] = [[...current[0]] as StrokeTuple];

    for (let i = 1; i < current.length - 1; i++) {
      const prev = current[i - 1];
      const curr = current[i];
      const ahead = current[i + 1];

      const v1x = curr[0] - prev[0];
      const v1y = curr[1] - prev[1];
      const v2x = ahead[0] - curr[0];
      const v2y = ahead[1] - curr[1];
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);

      let isCorner = false;
      if (len1 > 1e-4 && len2 > 1e-4) {
        const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
        // dot == 1 means straight; smaller dot means sharper turn
        if (dot < cornerCosThreshold) {
          isCorner = true;
        }
      }

      if (isCorner) {
        next.push([curr[0], curr[1], curr[2]]);
      } else {
        next.push([
          0.25 * prev[0] + 0.5 * curr[0] + 0.25 * ahead[0],
          0.25 * prev[1] + 0.5 * curr[1] + 0.25 * ahead[1],
          0.25 * prev[2] + 0.5 * curr[2] + 0.25 * ahead[2],
        ]);
      }
    }

    next.push([...current[current.length - 1]] as StrokeTuple);
    current = next;
  }

  return current;
}

function perpendicularDistance(
  pt: StrokeTuple,
  lineStart: StrokeTuple,
  lineEnd: StrokeTuple
): number {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  if (dx === 0 && dy === 0) {
    return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
  }
  const area2 = Math.abs(
    dy * pt[0] - dx * pt[1] + lineEnd[0] * lineStart[1] - lineEnd[1] * lineStart[0]
  );
  return area2 / Math.hypot(dx, dy);
}

/**
 * Ramer-Douglas-Peucker polyline simplification preserving endpoints and pressure values.
 */
export function simplifyStrokeRDP(
  points: StrokeTuple[],
  epsilon: number
): StrokeTuple[] {
  if (points.length <= 2 || epsilon <= 0) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  let maxDist = 0;
  let splitIndex = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIndex = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyStrokeRDP(points.slice(0, splitIndex + 1), epsilon);
    const right = simplifyStrokeRDP(points.slice(splitIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [
    [first[0], first[1], first[2]],
    [last[0], last[1], last[2]],
  ];
}
