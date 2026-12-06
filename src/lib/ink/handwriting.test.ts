import { describe, it, expect, vi, afterEach } from 'vitest';
import * as Y from 'yjs';
import { elementType } from '@/types/type';
import { getFreehandSelectionBounds } from './rasterizeStrokes';
import { POST } from '@/app/api/handwriting/route';

function makeFreehandYEl(
  doc: Y.Doc,
  id: string,
  originX: number,
  originY: number,
  pts: [number, number][]
): Y.Map<unknown> {
  const el = new Y.Map<unknown>();
  doc.getMap('elements').set(id, el);
  el.set('id', id);
  el.set('type', elementType.Freehand);
  el.set('x', originX);
  el.set('y', originY);
  el.set('isDeleted', false);
  const arr = new Y.Array<Y.Map<number>>();
  for (const [px, py] of pts) {
    const pm = new Y.Map<number>();
    pm.set('x', px);
    pm.set('y', py);
    pm.set('pressure', 0.5);
    arr.push([pm]);
  }
  el.set('points', arr);
  return el;
}

describe('getFreehandSelectionBounds', () => {
  it('computes combined bounds across multiple freehand strokes and ignores non-freehand', () => {
    const doc = new Y.Doc();
    const s1 = makeFreehandYEl(doc, 's1', 100, 50, [
      [0, 0],
      [40, 20],
    ]);
    const s2 = makeFreehandYEl(doc, 's2', 160, 40, [
      [0, 10],
      [30, 50],
    ]);
    const rect = new Y.Map<unknown>();
    doc.getMap('elements').set('r1', rect);
    rect.set('type', elementType.Rectangle);
    rect.set('x', 0);
    rect.set('y', 0);
    rect.set('width', 500);
    rect.set('height', 500);

    const bounds = getFreehandSelectionBounds([s1, s2, rect]);
    expect(bounds).toEqual({
      x: 100,
      y: 50,
      width: 90,
      height: 40,
    });
  });

  it('returns null when no active freehand strokes exist', () => {
    const doc = new Y.Doc();
    const rect = new Y.Map<unknown>();
    doc.getMap('elements').set('r1', rect);
    rect.set('type', elementType.Rectangle);
    expect(getFreehandSelectionBounds([rect])).toBeNull();
  });
});

describe('/api/handwriting route', () => {
  const origNvidia = process.env.NVIDIA_API_KEY;
  const origOpenrouter = process.env.OPENROUTER_API_KEY;

  afterEach(() => {
    process.env.NVIDIA_API_KEY = origNvidia;
    process.env.OPENROUTER_API_KEY = origOpenrouter;
    vi.restoreAllMocks();
  });

  it('rejects non-image payloads with 400', async () => {
    const req = new Request('http://localhost/api/handwriting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: 'not-an-image' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 503 cleanly when no vision API keys are configured', async () => {
    delete process.env.NVIDIA_API_KEY;
    delete process.env.OPENROUTER_API_KEY;

    const req = new Request('http://localhost/api/handwriting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(503);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toContain('No Vision LLM API key');
  });
});
