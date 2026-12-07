import type { StrokeTuple } from './oneEuroFilter';
import { normalizeCursiveSlant } from './cursive';

export type WritingGuideStyle = 'off' | 'lined' | 'cursive';

export const LINED_SPACING = 44;
export const CURSIVE_BAND_HEIGHT = 76;
export const CURSIVE_MIDLINE_RATIO = 0.34;
export const CURSIVE_BASELINE_RATIO = 0.68;

export interface GuideRowMetrics {
  rowHeight: number;
  baselineOffset: number;
  xHeight: number;
}

export function getGuideRowMetrics(style: WritingGuideStyle): GuideRowMetrics {
  if (style === 'cursive') {
    const baselineOffset = CURSIVE_BAND_HEIGHT * CURSIVE_BASELINE_RATIO;
    const midlineOffset = CURSIVE_BAND_HEIGHT * CURSIVE_MIDLINE_RATIO;
    return {
      rowHeight: CURSIVE_BAND_HEIGHT,
      baselineOffset,
      xHeight: baselineOffset - midlineOffset,
    };
  }
  return {
    rowHeight: LINED_SPACING,
    baselineOffset: 0,
    xHeight: 24,
  };
}

export function getNearestGuideBaselineY(
  y: number,
  style: WritingGuideStyle
): number {
  const { rowHeight, baselineOffset } = getGuideRowMetrics(style);
  const k = Math.round((y - baselineOffset) / rowHeight);
  return k * rowHeight + baselineOffset;
}

interface StrokeBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

function getPointsBox(points: StrokeTuple[]): StrokeBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of points) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  if (!isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 };
  }
  const width = maxX - minX;
  const height = maxY - minY;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
  };
}

/**
 * Small marks like i-dots, j-dots, or short t-bars should move with their parent word
 * rather than being pulled down onto the baseline on their own.
 */
export function isAccessoryStroke(points: StrokeTuple[]): boolean {
  const box = getPointsBox(points);
  return box.width < 22 && box.height < 14;
}

/**
 * Finds the true writing baseline of a word using bottom letter troughs (local y maxima)
 * and taking the 45th percentile so 1-2 deep descenders (g, y, p, q) hang below the line.
 */
export function detectWordBaselineY(strokes: StrokeTuple[][]): number {
  const primaries = strokes.filter((s) => s.length > 0 && !isAccessoryStroke(s));
  const targetStrokes = primaries.length > 0 ? primaries : strokes;
  const allPts = targetStrokes.flat();
  if (allPts.length === 0) return 0;

  const box = getPointsBox(allPts);
  if (box.width < 12) {
    return box.maxY;
  }

  // Collect local bottom troughs (where stroke reaches a bottom turn in y)
  const troughs: number[] = [];
  for (const stroke of targetStrokes) {
    if (stroke.length < 3) continue;
    for (let i = 1; i < stroke.length - 1; i++) {
      const prevY = stroke[i - 1][1];
      const currY = stroke[i][1];
      const nextY = stroke[i + 1][1];
      if (currY >= prevY && currY >= nextY && (currY > prevY || currY > nextY)) {
        troughs.push(currY);
      }
    }
  }

  if (troughs.length >= 2) {
    const sorted = troughs.sort((a, b) => a - b);
    const pctIndex = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.45));
    return sorted[pctIndex];
  }

  // Fallback for smooth arcs/lines without sharp turns: sample segments into wider buckets
  const bucketCount = Math.max(1, Math.min(8, Math.round(box.width / 16)));
  const bucketW = box.width / bucketCount;
  const bucketMaxYs: number[] = Array(bucketCount).fill(-Infinity);

  for (const stroke of targetStrokes) {
    for (let i = 0; i < stroke.length; i++) {
      const [px, py] = stroke[i];
      const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((px - box.minX) / bucketW)));
      if (py > bucketMaxYs[idx]) bucketMaxYs[idx] = py;
    }
  }

  const valid = bucketMaxYs.filter((y) => isFinite(y)).sort((a, b) => a - b);
  if (valid.length < 3) {
    return box.maxY;
  }

  const pctIndex = Math.min(valid.length - 1, Math.floor((valid.length - 1) * 0.5));
  return valid[pctIndex];
}

function estimateSlopeAngle(strokes: StrokeTuple[][]): number {
  const primaries = strokes.filter((s) => s.length > 0 && !isAccessoryStroke(s));
  const pts = (primaries.length > 0 ? primaries : strokes).flat();
  if (pts.length < 6) return 0;

  const box = getPointsBox(pts);
  if (box.width < Math.max(28, box.height * 1.25)) return 0;

  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of pts) {
    sumX += x;
    sumY += y;
  }
  const meanX = sumX / pts.length;
  const meanY = sumY / pts.length;

  let num = 0;
  let den = 0;
  for (const [x, y] of pts) {
    const dx = x - meanX;
    num += dx * (y - meanY);
    den += dx * dx;
  }
  if (den < 1e-4) return 0;

  const angle = Math.atan(num / den);
  const maxRad = (18 * Math.PI) / 180;
  if (Math.abs(angle) > maxRad || Math.abs(angle) < 0.015) return 0;
  return angle;
}

export interface WordStrokeItem<T> {
  item: T;
  points: StrokeTuple[];
}

/**
 * Groups nearby handwritten strokes into word clusters, keeping i-dots and t-bars
 * attached to the word underneath them.
 */
export function clusterStrokesIntoWords<T>(
  items: WordStrokeItem<T>[]
): WordStrokeItem<T>[][] {
  if (items.length === 0) return [];

  const withBoxes = items.map((entry) => ({
    ...entry,
    box: getPointsBox(entry.points),
    accessory: isAccessoryStroke(entry.points),
  }));

  const primaries = withBoxes.filter((e) => !e.accessory);
  const accessories = withBoxes.filter((e) => e.accessory);

  // Sort top-to-bottom by rough line band, then left-to-right
  primaries.sort((a, b) => {
    const rowDiff = Math.round(a.box.cy / 36) - Math.round(b.box.cy / 36);
    if (rowDiff !== 0) return rowDiff;
    return a.box.minX - b.box.minX;
  });

  const groups: Array<{
    members: typeof withBoxes;
    box: StrokeBox;
  }> = [];

  for (const entry of primaries) {
    let matched: (typeof groups)[number] | null = null;
    for (const grp of groups) {
      const sameRow =
        Math.abs(entry.box.cy - grp.box.cy) < 38 ||
        (entry.box.minY <= grp.box.maxY && entry.box.maxY >= grp.box.minY);
      if (!sameRow) continue;

      const horizGap = Math.max(
        entry.box.minX - grp.box.maxX,
        grp.box.minX - entry.box.maxX
      );
      if (horizGap <= 22) {
        matched = grp;
        break;
      }
    }

    if (matched) {
      matched.members.push(entry);
      const allPts = matched.members.flatMap((m) => m.points);
      matched.box = getPointsBox(allPts);
    } else {
      groups.push({ members: [entry], box: entry.box });
    }
  }

  for (const acc of accessories) {
    let bestGroup: (typeof groups)[number] | null = null;
    let bestDist = Infinity;

    for (const grp of groups) {
      const withinX =
        acc.box.cx >= grp.box.minX - 14 && acc.box.cx <= grp.box.maxX + 14;
      const distY = Math.abs(acc.box.cy - grp.box.cy);
      if (withinX && distY < 60 && distY < bestDist) {
        bestDist = distY;
        bestGroup = grp;
      }
    }

    if (bestGroup) {
      bestGroup.members.push(acc);
    } else {
      groups.push({ members: [acc], box: acc.box });
    }
  }

  return groups.map((g) => g.members.map(({ item, points }) => ({ item, points })));
}

/**
 * Aligns a group of strokes (a word + its dots/crossbars) to the nearest guide line:
 * levels tilt, snaps the detected baseline to the guide row, optionally normalizes
 * height toward the guide x-height, and optionally unifies slant.
 */
export function alignWordGroupToGuide(
  groupStrokes: StrokeTuple[][],
  guideStyle: WritingGuideStyle,
  options: {
    straighten?: boolean;
    normalizeHeight?: boolean;
    normalizeSlant?: boolean;
  } = {}
): StrokeTuple[][] {
  if (groupStrokes.length === 0) return [];
  let current = groupStrokes.map((s) => s.map((p) => [p[0], p[1], p[2]] as StrokeTuple));

  const allPts = current.flat();
  if (allPts.length === 0) return current;
  const wordBox = getPointsBox(allPts);

  // 1. Level uphill/downhill tilt around word center
  if (options.straighten !== false) {
    const tiltAngle = estimateSlopeAngle(current);
    if (tiltAngle !== 0) {
      const cosA = Math.cos(-tiltAngle);
      const sinA = Math.sin(-tiltAngle);
      current = current.map((stroke) =>
        stroke.map(([x, y, pressure]) => {
          const dx = x - wordBox.cx;
          const dy = y - wordBox.cy;
          return [
            wordBox.cx + dx * cosA - dy * sinA,
            wordBox.cy + dx * sinA + dy * cosA,
            pressure,
          ];
        })
      );
    }
  }

  // 2. Detect true word baseline (ignoring descenders) & snap to nearest guide baseline
  const detectedBaseY = detectWordBaselineY(current);
  const targetBaseY = getNearestGuideBaselineY(detectedBaseY, guideStyle);

  // 3. Optional gentle height normalization toward guide x-height
  if (options.normalizeHeight && wordBox.width > 14 && wordBox.height > 12) {
    const primaries = current.filter((s) => !isAccessoryStroke(s));
    const pPts = (primaries.length > 0 ? primaries : current).flat();
    const pBox = getPointsBox(pPts);
    const { xHeight } = getGuideRowMetrics(guideStyle);
    const bodySpan = Math.max(8, detectedBaseY - pBox.minY);
    // Target either x-height (~26px) or ascender+x-height (~52px) depending on whether stroke has tall letters
    const expectedSpan = bodySpan > xHeight * 1.45 ? xHeight * 2.0 : xHeight;
    const rawScale = expectedSpan / bodySpan;
    const clampedScale = Math.max(0.8, Math.min(1.25, rawScale));

    if (Math.abs(clampedScale - 1) > 0.04) {
      current = current.map((stroke) =>
        stroke.map(([x, y, pressure]) => [
          x,
          detectedBaseY + (y - detectedBaseY) * clampedScale,
          pressure,
        ])
      );
    }
  }

  // 4. Vertical shift onto target guide baseline
  const dy = targetBaseY - detectedBaseY;
  current = current.map((stroke) =>
    stroke.map(([x, y, pressure]) => [x, y + dy, pressure])
  );

  // 5. Optional subtle cursive slant unification
  if (options.normalizeSlant) {
    current = current.map((stroke) =>
      stroke.length >= 6 && !isAccessoryStroke(stroke)
        ? normalizeCursiveSlant(stroke, 8)
        : stroke
    );
  }

  return current;
}

/**
 * Live auto-align helper for a newly finished stroke (`pointerup`):
 * leaves tiny accessory marks (like i-dots or t-bars) positioned relative to an
 * existing nearby word below them, while snapping primary strokes to the nearest guide line.
 */
export function autoAlignStrokeToGuides(
  points: StrokeTuple[],
  existingStrokes: StrokeTuple[][],
  guideStyle: WritingGuideStyle
): StrokeTuple[] {
  if (guideStyle === 'off' || points.length === 0) {
    return points.map((p) => [p[0], p[1], p[2]]);
  }

  if (isAccessoryStroke(points)) {
    const accBox = getPointsBox(points);
    const hasParentWord = existingStrokes.some((s) => {
      if (s.length === 0 || isAccessoryStroke(s)) return false;
      const b = getPointsBox(s);
      const withinX = accBox.cx >= b.minX - 14 && accBox.cx <= b.maxX + 14;
      const nearY = Math.abs(accBox.cy - b.cy) < 60;
      return withinX && nearY;
    });
    if (hasParentWord) {
      return points.map((p) => [p[0], p[1], p[2]]);
    }
  }

  const [aligned] = alignWordGroupToGuide([points], guideStyle, {
    straighten: true,
    normalizeHeight: false,
    normalizeSlant: false,
  });
  return aligned || points;
}
