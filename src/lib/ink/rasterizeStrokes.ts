import * as Y from 'yjs';
import getStroke from 'perfect-freehand';
import { elementType } from '@/types/type';
import { getSvgPathFromStroke } from '@/lib/utils/drawingUtility/getSVGStroke';
import { getFreehandStrokeOptions, type PenPreset } from '@/lib/ink/presets';

export interface StrokeBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes the combined world-space bounding box of the given Freehand Yjs elements.
 * Returns null if none of the elements are active freehand strokes.
 */
export function getFreehandSelectionBounds(
  elements: Y.Map<unknown>[]
): StrokeBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  for (const el of elements) {
    if (!el || el.get('isDeleted') || el.get('type') !== elementType.Freehand) {
      continue;
    }

    const originX = Number(el.get('x')) || 0;
    const originY = Number(el.get('y')) || 0;
    const pointsArr = el.get('points') as Y.Array<Y.Map<number>> | undefined;

    if (pointsArr && pointsArr.length > 0) {
      const pts = pointsArr.toArray();
      for (const p of pts) {
        const px = originX + (Number(p.get('x')) || 0);
        const py = originY + (Number(p.get('y')) || 0);
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
        found = true;
      }
    } else {
      const w = Number(el.get('width')) || 0;
      const h = Number(el.get('height')) || 0;
      minX = Math.min(minX, originX, originX + w);
      minY = Math.min(minY, originY, originY + h);
      maxX = Math.max(maxX, originX, originX + w);
      maxY = Math.max(maxY, originY, originY + h);
      found = true;
    }
  }

  if (!found || !isFinite(minX) || !isFinite(minY)) {
    return null;
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

/**
 * Renders selected Freehand elements onto a high-contrast white offscreen canvas
 * and returns a PNG data URL suitable for Vision OCR, along with world bounds.
 */
export function rasterizeFreehandToDataUrl(
  elements: Y.Map<unknown>[]
): { dataUrl: string; bounds: StrokeBounds } | null {
  if (typeof document === 'undefined') return null;

  const freehandEls = elements.filter(
    (el) => el && !el.get('isDeleted') && el.get('type') === elementType.Freehand
  );
  const bounds = getFreehandSelectionBounds(freehandEls);
  if (!bounds) return null;

  const padding = 28;
  const rawW = bounds.width + padding * 2;
  const rawH = bounds.height + padding * 2;
  const maxDim = 1400;
  const scale = Math.min(2, maxDim / Math.max(rawW, rawH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, Math.ceil(rawW * scale));
  canvas.height = Math.max(64, Math.ceil(rawH * scale));

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-bounds.x + padding, -bounds.y + padding);
  ctx.fillStyle = '#111827';

  for (const el of freehandEls) {
    const x = Number(el.get('x')) || 0;
    const y = Number(el.get('y')) || 0;
    const pointsArr = el.get('points') as Y.Array<Y.Map<number>> | undefined;
    if (!pointsArr || pointsArr.length === 0) continue;

    const pts = pointsArr.toArray().map((p) => ({
      x: Number(p.get('x')) || 0,
      y: Number(p.get('y')) || 0,
      pressure: Number(p.get('pressure') ?? 0.5),
    }));

    let pathLength = 0;
    for (let i = 1; i < pts.length; i++) {
      pathLength += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }

    const penPreset = (el.get('penPreset') as PenPreset | undefined) || 'pen';
    const strokeWidth = Math.max(2, Number(el.get('strokeWidth')) || 2);
    const options = getFreehandStrokeOptions({
      strokeWidth,
      penPreset,
      pathLength,
      isComplete: true,
    });

    const stroke = getStroke(pts, options);
    const svgPath = getSvgPathFromStroke(stroke);
    if (!svgPath) continue;

    ctx.save();
    ctx.translate(x, y);
    ctx.fill(new Path2D(svgPath));
    ctx.restore();
  }

  ctx.restore();
  return {
    dataUrl: canvas.toDataURL('image/png'),
    bounds,
  };
}
