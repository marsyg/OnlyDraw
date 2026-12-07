'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import rough from 'roughjs';
import type { RoughCanvas } from 'roughjs/bin/canvas';
import * as Y from 'yjs';
import {
  ArrowLeft,
  ArrowRight,
  CornerDownLeft,
  Space,
  X,
  ZoomIn,
} from 'lucide-react';
import canvasDoc, { LOCAL_ORIGIN, UndoManager } from '@/Store/yjs-store';
import { useAppStore } from '@/Store/store';
import { actionType, elementType, PointsFreeHand } from '@/types/type';
import { handleDrawElement } from '@/lib/handleElement';
import yUtils from '@/lib/utils/createYElement';
import { DrawElements } from '@/lib/utils/drawingUtility/drawElement';
import {
  OneEuroFilter2D,
  shouldAcceptStrokePoint,
  simplifyStrokeRDP,
  smoothCornerPreserving,
} from '@/lib/ink/oneEuroFilter';
import {
  applyStickSlipGuard,
  beautifyCursiveStroke,
  trimClickImpactAndTail,
} from '@/lib/ink/cursive';

export interface ZoomWritePadProps {
  isDark: boolean;
  onCanvasRedraw: () => void;
}

export default function ZoomWritePad({
  isDark,
  onCanvasRedraw,
}: ZoomWritePadProps) {
  const isOpen = useAppStore((s) => s.isZoomWriteOpen);
  const setIsOpen = useAppStore((s) => s.setIsZoomWriteOpen);
  const camera = useAppStore((s) => s.camera);
  const strokeColor = useAppStore((s) => s.strokeColor);
  const strokeWidth = useAppStore((s) => s.strokeWidth);
  const opacity = useAppStore((s) => s.opacity);
  const hasShadow = useAppStore((s) => s.hasShadow);
  const penPreset = useAppStore((s) => s.penPreset);
  const stabilizerLevel = useAppStore((s) => s.stabilizerLevel);

  const [zoomFactor, setZoomFactor] = useState<2.5 | 3.5>(2.5);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [targetOrigin, setTargetOrigin] = useState<{ x: number; y: number }>(() => ({
    x: 0,
    y: 0,
  }));

  const padCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const roughPadRef = useRef<RoughCanvas | null>(null);
  const isDrawingRef = useRef(false);
  const activeElRef = useRef<Y.Map<unknown> | null>(null);
  const pointsRef = useRef<PointsFreeHand[]>([]);
  const boundsRef = useRef<{ minX: number; minY: number; maxX: number; maxY: number } | null>(null);
  const filterRef = useRef(new OneEuroFilter2D());
  const rollingStepRef = useRef(4);
  const maxLocalXRef = useRef(0);

  const padScale = Math.max(0.25, camera.scale * zoomFactor);

  // Initialize writing origin to center-left of current viewport when opened
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const worldCenterX = (vw / 2 - camera.x) / camera.scale;
    const worldCenterY = (vh / 2 - camera.y) / camera.scale;
    const padWorldW = 540 / Math.max(0.25, camera.scale * zoomFactor);
    const padWorldH = 150 / Math.max(0.25, camera.scale * zoomFactor);
    setTargetOrigin({
      x: worldCenterX - padWorldW * 0.45,
      y: worldCenterY - padWorldH * 0.5,
    });
    // Only re-center when pad is first opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const renderPad = useCallback(() => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!roughPadRef.current) {
      roughPadRef.current = rough.canvas(canvas);
    }

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const cssW = canvas.offsetWidth || 540;
    const cssH = canvas.offsetHeight || 150;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Draw 3-line cursive guides inside the magnified strip
    const ascY = Math.round(cssH * 0.18) + 0.5;
    const midY = Math.round(cssH * 0.45) + 0.5;
    const baseY = Math.round(cssH * 0.74) + 0.5;

    ctx.save();
    ctx.lineWidth = 1;

    ctx.setLineDash([]);
    ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.14)' : 'rgba(37, 99, 235, 0.12)';
    ctx.beginPath();
    ctx.moveTo(0, ascY);
    ctx.lineTo(cssW, ascY);
    ctx.stroke();

    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.24)' : 'rgba(37, 99, 235, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(cssW, midY);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.36)' : 'rgba(37, 99, 235, 0.34)';
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.lineTo(cssW, baseY);
    ctx.stroke();

    // Auto-advance trigger zone indicator on right edge
    if (autoAdvance) {
      ctx.fillStyle = isDark ? 'rgba(59, 130, 246, 0.06)' : 'rgba(37, 99, 235, 0.04)';
      ctx.fillRect(cssW * 0.76, 0, cssW * 0.24, cssH);
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.2)' : 'rgba(37, 99, 235, 0.18)';
      ctx.beginPath();
      ctx.moveTo(cssW * 0.76, 8);
      ctx.lineTo(cssW * 0.76, cssH - 8);
      ctx.stroke();
    }
    ctx.restore();

    // Render existing elements inside the magnified pad region
    ctx.save();
    ctx.setTransform(
      padScale * dpr,
      0,
      0,
      padScale * dpr,
      -targetOrigin.x * padScale * dpr,
      -targetOrigin.y * padScale * dpr
    );

    const viewRight = targetOrigin.x + cssW / padScale + 40;
    const viewBottom = targetOrigin.y + cssH / padScale + 40;
    canvasDoc.yElement.forEach((el) => {
      if (el.get('isDeleted')) return;
      const ex = Number(el.get('x')) || 0;
      const ey = Number(el.get('y')) || 0;
      const ew = Number(el.get('width')) || 0;
      const eh = Number(el.get('height')) || 0;
      if (ex + ew < targetOrigin.x - 40 || ex > viewRight) return;
      if (ey + eh < targetOrigin.y - 40 || ey > viewBottom) return;
      DrawElements({ ctx, element: el, rc: roughPadRef.current! });
    });

    ctx.restore();
  }, [isDark, autoAdvance, padScale, targetOrigin]);

  useEffect(() => {
    if (!isOpen) return;
    renderPad();
    const observer = () => renderPad();
    canvasDoc.yElement.observeDeep(observer);
    return () => {
      canvasDoc.yElement.unobserveDeep(observer);
    };
  }, [isOpen, renderPad]);

  const shiftPad = useCallback(
    (dxFactor: number, dyFactor: number) => {
      const cssW = padCanvasRef.current?.offsetWidth || 540;
      const cssH = padCanvasRef.current?.offsetHeight || 150;
      setTargetOrigin((prev) => ({
        x: prev.x + (cssW * dxFactor) / padScale,
        y: prev.y + (cssH * dyFactor) / padScale,
      }));
    },
    [padScale]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const wx = targetOrigin.x + sx / padScale;
    const wy = targetOrigin.y + sy / padScale;

    filterRef.current.reset();
    filterRef.current.filter(sx, sy, e.timeStamp || performance.now(), stabilizerLevel);
    rollingStepRef.current = 4 / padScale;
    maxLocalXRef.current = sx;

    const initialPressure = 0.5;
    pointsRef.current = [[wx, wy, initialPressure]];
    boundsRef.current = { minX: wx, minY: wy, maxX: wx, maxY: wy };

    const activePreset = penPreset === 'fineliner' || penPreset === 'pen' || penPreset === 'cursive' || penPreset === 'brush'
      ? penPreset
      : 'cursive';

    const el = handleDrawElement({
      action: actionType.Drawing,
      element: elementType.Freehand,
      startPoint: [wx, wy],
      endPoint: [wx, wy],
      options: {
        strokeColor: strokeColor || '#18181b',
        strokeWidth: strokeWidth ?? 2,
        fillColor: 'transparent',
        isFillTransparent: true,
        fillStyle: 'solid',
        roughness: 0,
        boundaryStyle: 'solid',
        fillWeight: 3,
        opacity: opacity ?? 1,
        hasShadow: hasShadow ?? false,
        penPreset: activePreset,
        isStrokeComplete: false,
      },
      stroke: { points: [[0, 0, initialPressure]] },
    });
    if (!el) return;

    let created: Y.Map<unknown> | null = null;
    canvasDoc.doc.transact(() => {
      created = yUtils.createYElement(el);
      if (!canvasDoc.yElement.get(el.id) && created) {
        canvasDoc.yElement.set(el.id, created);
        canvasDoc.order.push([el.id]);
      }
    }, LOCAL_ORIGIN);

    if (created) {
      activeElRef.current = created;
      isDrawingRef.current = true;
      renderPad();
      onCanvasRedraw();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    if (!isDrawingRef.current || !activeElRef.current || pointsRef.current.length === 0) return;

    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const minWorldDist = 1.5 / padScale;

    const coalesced =
      typeof e.nativeEvent?.getCoalescedEvents === 'function'
        ? e.nativeEvent.getCoalescedEvents()
        : null;
    const samples = coalesced && coalesced.length > 0 ? coalesced : [e];

    const added: PointsFreeHand[] = [];
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      const sx = sample.clientX - rect.left;
      const sy = sample.clientY - rect.top;
      if (sx > maxLocalXRef.current) maxLocalXRef.current = sx;

      const [fx, fy] = filterRef.current.filter(
        sx,
        sy,
        sample.timeStamp || performance.now(),
        stabilizerLevel
      );
      const rawWx = targetOrigin.x + fx / padScale;
      const rawWy = targetOrigin.y + fy / padScale;
      const lastPt = pointsRef.current[pointsRef.current.length - 1];

      const guarded = applyStickSlipGuard(
        lastPt,
        rawWx,
        rawWy,
        rollingStepRef.current,
        3.2,
        14 / padScale
      );

      if (shouldAcceptStrokePoint(lastPt, guarded.x, guarded.y, minWorldDist)) {
        rollingStepRef.current = rollingStepRef.current * 0.75 + guarded.stepDist * 0.25;
        let pressure = 0.5;
        if (penPreset === 'cursive' && lastPt) {
          const dx = guarded.x - lastPt[0];
          const dy = guarded.y - lastPt[1];
          const len = Math.hypot(dx, dy);
          if (len > 1e-4) {
            pressure = Math.max(0.26, Math.min(0.86, 0.54 + (dy / len) * 0.25));
          }
        }
        const tup: PointsFreeHand = [guarded.x, guarded.y, pressure];
        pointsRef.current.push(tup);
        added.push(tup);
      }
    }

    if (added.length === 0) return;

    const prevB = boundsRef.current || {
      minX: pointsRef.current[0][0],
      minY: pointsRef.current[0][1],
      maxX: pointsRef.current[0][0],
      maxY: pointsRef.current[0][1],
    };
    let { minX, minY, maxX, maxY } = prevB;
    for (const [px, py] of added) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    const originShifted = minX < prevB.minX || minY < prevB.minY;
    boundsRef.current = { minX, minY, maxX, maxY };

    const targetEl = activeElRef.current;
    canvasDoc.doc.transact(() => {
      targetEl.set('width', maxX - minX);
      targetEl.set('height', maxY - minY);
      const existing = targetEl.get('points') as Y.Array<Y.Map<number>> | undefined;
      if (!originShifted && existing) {
        const maps = added.map(([px, py, pressure]) => {
          const pm = new Y.Map<number>();
          pm.set('x', px - minX);
          pm.set('y', py - minY);
          pm.set('pressure', pressure);
          return pm;
        });
        existing.push(maps);
      } else {
        targetEl.set('x', minX);
        targetEl.set('y', minY);
        const rebuilt = new canvasDoc.Y.Array<Y.Map<number>>();
        pointsRef.current.forEach(([px, py, pressure]) => {
          const pm = new Y.Map<number>();
          pm.set('x', px - minX);
          pm.set('y', py - minY);
          pm.set('pressure', pressure);
          rebuilt.push([pm]);
        });
        targetEl.set('points', rebuilt);
      }
    }, LOCAL_ORIGIN);

    renderPad();
    onCanvasRedraw();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    if (!isDrawingRef.current || !activeElRef.current) return;

    try {
      padCanvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {}

    const targetEl = activeElRef.current;
    const rawPts = pointsRef.current;
    let finalized: PointsFreeHand[];

    if (penPreset === 'cursive' && rawPts.length >= 4) {
      const beautified = beautifyCursiveStroke(rawPts, {
        straighten: false,
        normalizeSlant: false,
        nibShading: true,
      });
      finalized = beautified.length > 4 ? simplifyStrokeRDP(beautified, 0.22 / padScale) : beautified;
    } else {
      const trimmed = rawPts.length >= 5 ? trimClickImpactAndTail(rawPts) : rawPts;
      const smoothed =
        stabilizerLevel !== 'off' && trimmed.length >= 4
          ? smoothCornerPreserving(trimmed, 1, 42)
          : trimmed;
      finalized = smoothed.length > 3 ? simplifyStrokeRDP(smoothed, 0.35 / padScale) : smoothed;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of finalized) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }

    canvasDoc.doc.transact(() => {
      targetEl.set('x', minX);
      targetEl.set('y', minY);
      targetEl.set('width', maxX - minX);
      targetEl.set('height', maxY - minY);
      targetEl.set('isStrokeComplete', true);
      const normalized = new canvasDoc.Y.Array<Y.Map<number>>();
      finalized.forEach(([px, py, pressure]) => {
        const pm = new Y.Map<number>();
        pm.set('x', px - minX);
        pm.set('y', py - minY);
        pm.set('pressure', pressure);
        normalized.push([pm]);
      });
      targetEl.set('points', normalized);
    }, LOCAL_ORIGIN);

    UndoManager.stopCapturing();
    isDrawingRef.current = false;
    activeElRef.current = null;
    pointsRef.current = [];
    boundsRef.current = null;

    const cssW = padCanvasRef.current?.offsetWidth || 540;
    if (autoAdvance && maxLocalXRef.current > cssW * 0.74) {
      shiftPad(0.45, 0);
    }

    renderPad();
    onCanvasRedraw();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-50 w-[560px] max-w-[calc(100vw-1.5rem)] rounded-2xl border shadow-2xl backdrop-blur-xl overflow-hidden select-none ${
            isDark
              ? 'bg-zinc-900/95 border-zinc-800 text-zinc-100 shadow-black/60'
              : 'bg-white/95 border-zinc-200/90 text-zinc-900 shadow-zinc-300/50'
          }`}
        >
          {/* Header Bar */}
          <div
            className={`px-3 py-2 flex items-center justify-between gap-2 border-b ${
              isDark ? 'border-zinc-800 bg-zinc-950/50' : 'border-zinc-100 bg-zinc-50/90'
            }`}
          >
            <div className="flex items-center gap-2">
              <ZoomIn size={14} className="text-blue-500" />
              <span className="text-xs font-bold tracking-wide">
                Cursive Zoom Pad ({zoomFactor}×)
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoomFactor((z) => (z === 2.5 ? 3.5 : 2.5))}
                className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors ${
                  isDark
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                    : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                }`}
                title="Switch magnification"
              >
                {zoomFactor === 2.5 ? '3.5×' : '2.5×'}
              </button>

              <button
                type="button"
                onClick={() => setAutoAdvance((a) => !a)}
                className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors ${
                  autoAdvance
                    ? 'bg-blue-600 text-white border-blue-500'
                    : isDark
                      ? 'bg-zinc-800 border-zinc-700 text-zinc-300'
                      : 'bg-white border-zinc-200 text-zinc-600'
                }`}
                title="Automatically scroll right when you reach the right side"
              >
                Auto →
              </button>

              <button
                type="button"
                onClick={() => shiftPad(-0.35, 0)}
                className={`p-1 rounded-md border transition-colors ${
                  isDark
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                    : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                }`}
                title="Step left"
              >
                <ArrowLeft size={12} />
              </button>

              <button
                type="button"
                onClick={() => shiftPad(0.28, 0)}
                className={`p-1 rounded-md border transition-colors ${
                  isDark
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                    : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                }`}
                title="Add space / advance right"
              >
                <Space size={12} />
              </button>

              <button
                type="button"
                onClick={() => shiftPad(0.45, 0)}
                className={`p-1 rounded-md border transition-colors ${
                  isDark
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                    : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                }`}
                title="Step right"
              >
                <ArrowRight size={12} />
              </button>

              <button
                type="button"
                onClick={() => shiftPad(0, 0.72)}
                className={`p-1 rounded-md border transition-colors ${
                  isDark
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                    : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                }`}
                title="Next writing line"
              >
                <CornerDownLeft size={12} />
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className={`p-1 rounded-md transition-colors ${
                  isDark
                    ? 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                    : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
                }`}
                title="Close Cursive Zoom Pad"
                aria-label="Close Cursive Zoom Pad"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          {/* Magnified Writing Surface */}
          <canvas
            ref={padCanvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-[150px] touch-none cursor-crosshair block"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
