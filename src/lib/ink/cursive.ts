import type { StrokeTuple } from './oneEuroFilter';

/**
 * Prevents sudden static-friction "stick-slip" spikes on a mousepad or trackpad.
 * If a single frame jumps much farther than the recent rolling pace, it clamps
 * the excess jump while preserving the movement direction.
 */
export function applyStickSlipGuard(
  prev: StrokeTuple | undefined,
  nextX: number,
  nextY: number,
  rollingStepDist: number,
  maxBurstMultiplier = 3.2,
  minClampFloor = 14
): { x: number; y: number; stepDist: number } {
  if (!prev) {
    return { x: nextX, y: nextY, stepDist: 0 };
  }

  const dx = nextX - prev[0];
  const dy = nextY - prev[1];
  const dist = Math.hypot(dx, dy);

  const allowedMax = Math.max(minClampFloor, rollingStepDist * maxBurstMultiplier);
  if (rollingStepDist > 0.5 && dist > allowedMax && dist > 1e-4) {
    const scale = allowedMax / dist;
    return {
      x: prev[0] + dx * scale,
      y: prev[1] + dy * scale,
      stepDist: allowedMax,
    };
  }

  return { x: nextX, y: nextY, stepDist: dist };
}

/**
 * Trims initial click-down micro-hook and final finger lift-off drift flicks
 * that commonly happen on trackpads and mousepads.
 */
export function trimClickImpactAndTail(points: StrokeTuple[]): StrokeTuple[] {
  if (points.length < 5) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const out = points.map((p) => [p[0], p[1], p[2]] as StrokeTuple);

  // Compute median segment length to spot outlier spikes
  const lengths: number[] = [];
  for (let i = 1; i < out.length; i++) {
    lengths.push(Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  }
  const sorted = [...lengths].sort((a, b) => a - b);
  const medianLen = Math.max(1, sorted[Math.floor(sorted.length / 2)] || 1);

  // Check initial click-down micro-hook (sharp immediate reversal on first step)
  const v0x = out[1][0] - out[0][0];
  const v0y = out[1][1] - out[0][1];
  const v1x = out[2][0] - out[1][0];
  const v1y = out[2][1] - out[1][1];
  const l0 = Math.hypot(v0x, v0y);
  const l1 = Math.hypot(v1x, v1y);
  if (l0 > 0.5 && l1 > 0.5 && l0 < medianLen * 0.9) {
    const dot = (v0x * v1x + v0y * v1y) / (l0 * l1);
    if (dot < -0.5) {
      out.shift();
    }
  }

  // Check final lift-off flick (sharp turn + abnormally long final jump)
  if (out.length >= 5) {
    const n = out.length;
    const prevX = out[n - 2][0] - out[n - 3][0];
    const prevY = out[n - 2][1] - out[n - 3][1];
    const lastX = out[n - 1][0] - out[n - 2][0];
    const lastY = out[n - 1][1] - out[n - 2][1];
    const lp = Math.hypot(prevX, prevY);
    const ll = Math.hypot(lastX, lastY);
    if (lp > 0.5 && ll > medianLen * 2.6) {
      const dot = (prevX * lastX + prevY * lastY) / (lp * ll);
      if (dot < 0.25) {
        out.pop();
      }
    }
  }

  return out;
}

/**
 * 5-point cubic Savitzky-Golay polynomial filter: [-3, 12, 17, 12, -3] / 35.
 * Scrubs mousepad wobble while preserving tall peaks (l, h, t), valleys (g, y),
 * and open cursive loops (e, o, a).
 */
export function applySavitzkyGolay(points: StrokeTuple[]): StrokeTuple[] {
  if (points.length < 5) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const weights = [-3, 12, 17, 12, -3];
  const norm = 35;
  const result: StrokeTuple[] = [
    [points[0][0], points[0][1], points[0][2]],
    [points[1][0], points[1][1], points[1][2]],
  ];

  for (let i = 2; i < points.length - 2; i++) {
    let sx = 0;
    let sy = 0;
    for (let k = -2; k <= 2; k++) {
      const w = weights[k + 2];
      sx += points[i + k][0] * w;
      sy += points[i + k][1] * w;
    }
    result.push([sx / norm, sy / norm, points[i][2]]);
  }

  const n = points.length;
  result.push([points[n - 2][0], points[n - 2][1], points[n - 2][2]]);
  result.push([points[n - 1][0], points[n - 1][1], points[n - 1][2]]);
  return result;
}

/**
 * Fits a smooth Catmull-Rom spline through anchor vertices so cursive loops
 * stay rounded and fluid instead of looking polygonal.
 */
export function fitCatmullRomSpline(
  points: StrokeTuple[],
  subdivisions = 2,
  tension = 0.5
): StrokeTuple[] {
  if (points.length < 3 || subdivisions <= 1) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const out: StrokeTuple[] = [];
  const n = points.length;

  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];

    out.push([p1[0], p1[1], p1[2]]);

    for (let step = 1; step < subdivisions; step++) {
      const t = step / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;

      const m1x = tension * (p2[0] - p0[0]);
      const m1y = tension * (p2[1] - p0[1]);
      const m2x = tension * (p3[0] - p1[0]);
      const m2y = tension * (p3[1] - p1[1]);

      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;

      const x = h00 * p1[0] + h10 * m1x + h01 * p2[0] + h11 * m2x;
      const y = h00 * p1[1] + h10 * m1y + h01 * p2[1] + h11 * m2y;
      const pressure = p1[2] + (p2[2] - p1[2]) * t;

      out.push([x, y, pressure]);
    }
  }

  const last = points[n - 1];
  out.push([last[0], last[1], last[2]]);
  return out;
}

/**
 * Applies directional fountain-nib shading to pressure values:
 * - Upstrokes (dy < 0) become lighter/thinner (0.30 - 0.44)
 * - Downstrokes (dy > 0) become slightly fuller (0.58 - 0.82)
 * - Tight high-curvature loops stay slightly lighter so small letters don't clog shut.
 */
export function applyDirectionalNibShading(points: StrokeTuple[]): StrokeTuple[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [[points[0][0], points[0][1], 0.5]];

  const rawPressures: number[] = [];

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy);

    let target = 0.52;
    if (len > 1e-4) {
      // sinTheta in [-1, 1]: -1 = straight up, +1 = straight down
      const sinTheta = dy / len;
      target = 0.55 + sinTheta * 0.25;
    }

    // Curvature check: lighten slightly on tight turns to keep loops open
    if (i > 0 && i < points.length - 1) {
      const a = points[i - 1];
      const b = points[i];
      const c = points[i + 1];
      const v1x = b[0] - a[0];
      const v1y = b[1] - a[1];
      const v2x = c[0] - b[0];
      const v2y = c[1] - b[1];
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 > 1e-4 && l2 > 1e-4) {
        const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
        if (dot < 0.65) {
          target -= (0.65 - dot) * 0.12;
        }
      }
    }

    rawPressures.push(Math.max(0.24, Math.min(0.88, target)));
  }

  // Smooth pressure transitions along the stroke so thickness changes feel organic
  return points.map((p, i) => {
    const prevP = rawPressures[Math.max(0, i - 1)];
    const currP = rawPressures[i];
    const nextP = rawPressures[Math.min(rawPressures.length - 1, i + 1)];
    const blended = 0.25 * prevP + 0.5 * currP + 0.25 * nextP;
    return [p[0], p[1], blended];
  });
}

/**
 * Estimates baseline tilt angle (radians) of a horizontal word/line stroke
 * and returns corrected points leveled gently toward horizontal.
 * Leaves tall/vertical strokes untouched.
 */
export function straightenBaseline(
  points: StrokeTuple[],
  maxTiltDeg = 18
): StrokeTuple[] {
  if (points.length < 6) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;

  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumX += x;
    sumY += y;
  }

  const width = maxX - minX;
  const height = maxY - minY;
  // Only straighten word-like horizontal strokes
  if (width < Math.max(30, height * 1.35)) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const meanX = sumX / points.length;
  const meanY = sumY / points.length;

  let num = 0;
  let den = 0;
  for (const [x, y] of points) {
    const dx = x - meanX;
    num += dx * (y - meanY);
    den += dx * dx;
  }

  if (den < 1e-4) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const slope = num / den;
  const angle = Math.atan(slope);
  const maxRad = (maxTiltDeg * Math.PI) / 180;
  if (Math.abs(angle) > maxRad || Math.abs(angle) < 0.015) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const cosA = Math.cos(-angle);
  const sinA = Math.sin(-angle);
  return points.map(([x, y, pressure]) => {
    const dx = x - meanX;
    const dy = y - meanY;
    return [
      meanX + dx * cosA - dy * sinA,
      meanY + dx * sinA + dy * cosA,
      pressure,
    ];
  });
}

/**
 * Gently normalizes inconsistent forward/backward letter slant across a stroke
 * toward a clean cursive slant angle (default ~8 degrees forward lean).
 */
export function normalizeCursiveSlant(
  points: StrokeTuple[],
  targetSlantDeg = 8
): StrokeTuple[] {
  if (points.length < 6) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  let sumDx = 0;
  let sumDy = 0;
  let sumY = 0;
  let weightTotal = 0;

  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;

    // Focus on mostly vertical stems (ascenders/descenders) to estimate slant
    if (Math.abs(dy) > Math.abs(dx) * 1.15) {
      // Orient upward/downward consistently: align to positive dy
      const sign = dy >= 0 ? 1 : -1;
      sumDx += dx * sign;
      sumDy += dy * sign;
      weightTotal += len;
    }
  }

  for (const [, y] of points) {
    sumY += y;
  }

  if (weightTotal < 10 || Math.abs(sumDy) < 1e-4) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  // In screen coords (+y is down), a classic forward cursive lean has dx < 0 as y increases
  const currentAngle = Math.atan2(-sumDx, sumDy);
  const targetAngle = (targetSlantDeg * Math.PI) / 180;
  const maxCorrection = (28 * Math.PI) / 180;
  const deltaAngle = currentAngle - targetAngle;

  if (Math.abs(deltaAngle) > maxCorrection || Math.abs(deltaAngle) < 0.02) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  const meanY = sumY / points.length;
  // Apply gentle 60% correction so handwriting keeps natural character
  const shear = Math.tan(deltaAngle) * 0.6;

  return points.map(([x, y, pressure]) => [
    x + (y - meanY) * shear,
    y,
    pressure,
  ]);
}

/**
 * Full post-stroke cursive beautification pipeline:
 * 1. Trim click-down hook and lift-off tail
 * 2. Savitzky-Golay polynomial smoothing (preserves loop openings)
 * 3. Optional baseline straightening & slant normalization
 * 4. Catmull-Rom spline fitting + directional fountain-nib shading
 */
export function beautifyCursiveStroke(
  points: StrokeTuple[],
  options: {
    straighten?: boolean;
    normalizeSlant?: boolean;
    nibShading?: boolean;
  } = {}
): StrokeTuple[] {
  if (points.length < 3) {
    return options.nibShading ? applyDirectionalNibShading(points) : points.map((p) => [p[0], p[1], p[2]]);
  }

  let current = trimClickImpactAndTail(points);
  current = applySavitzkyGolay(current);

  if (options.straighten) {
    current = straightenBaseline(current);
  }
  if (options.normalizeSlant) {
    current = normalizeCursiveSlant(current);
  }

  current = fitCatmullRomSpline(current, 2, 0.5);

  if (options.nibShading !== false) {
    current = applyDirectionalNibShading(current);
  }

  return current;
}
