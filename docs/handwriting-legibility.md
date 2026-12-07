# Making Mouse & Trackpad Handwriting Readable

## Why This Document Exists

Writing with a mouse or laptop trackpad is much harder than writing with a real pen:
- You use your wrist or one finger instead of a steady pen grip.
- Pressing down on a trackpad button while dragging adds friction and makes your finger shake.
- Fast letter loops (`e`, `o`, `g`, `l`) often lose points between screen refreshes and turn into jagged corners.
- Short strokes (like the dot on an `i` or the cross on a `t`) can fade or clip if the ink engine expects a pressure-sensitive stylus.

This document logs every change made to fix those problems in OnlyDraw, explained in plain language.

---

## Summary of What Changed (Step by Step)

### Part 1 — Better Pen Settings & Smart Smoothing
**Files:** `src/lib/ink/oneEuroFilter.ts`, `src/lib/ink/presets.ts`, `src/lib/ink/ink.test.ts`

1. **Smart speed-based smoothing (1-Euro Filter)**
   - **Problem:** Basic smoothing makes fast writing lag behind the cursor and shrinks small letters. No smoothing leaves shaky mouse wobble.
   - **Fix:** The 1-Euro filter adjusts automatically based on how fast you move:
     - When you move **slowly** (shaky corners, careful strokes), it smooths out hand tremor.
     - When you move **quickly** (sweeping loops and long lines), it steps back so there is almost zero lag.
   - **Options:** `Off`, `Light`, `Med` (default), and `Strong`.

2. **Three Pen Styles instead of one**
   - **Fineliner:** Even line thickness from start to finish (no simulated pressure thinning). Best for small, readable notes with a mouse or trackpad.
   - **Ink Pen (Default):** Slight natural line variation without fading out short strokes.
   - **Brush:** Expressive thick-to-thin strokes and tapered ends for sketching and calligraphy.

3. **Fixed short letters disappearing or clipping**
   - Removed aggressive end-tapering on `Fineliner` and `Ink Pen` so dots on `i`, `t` bars, and short letters stay solid.
   - Marked finished strokes as complete (`last: true` in `perfect-freehand`) so the tail of every letter reaches where you actually lifted the cursor.

---

### Part 2 — Faster, Cleaner Stroke Recording
**Files:** `src/types/type.ts`, `src/Store/store.ts`, `src/lib/handleElement.ts`, `src/lib/utils/createYElement.ts`, `src/lib/utils/drawingUtility/drawElement.ts`, `src/hooks/useCanvasPointerEvents.ts`, `src/app/canvas/page.tsx`

1. **Capturing missed points (`getCoalescedEvents`)**
   - Browsers group multiple hardware mouse/trackpad movements into a single screen frame. Reading all coalesced sub-frame points keeps round letters (`o`, `a`, `e`) curved instead of turning them into triangles or polygons.
2. **Skipping tiny stationary jitters**
   - Points closer than `1.5px` on screen from the last accepted point are ignored so pausing briefly does not create ink blobs.
3. **Keeping sharp letter corners crisp**
   - When you finish a stroke, a corner-aware pass smooths shaky curves while leaving sharp turns (`A`, `M`, `W`, `k`, `z`) sharp, then trims unnecessary duplicate points.
4. **Removing lag during long strokes**
   - Previously, every tiny pointer movement rebuilt the entire point list from scratch inside Yjs. Now new points are appended directly while drawing, keeping the canvas smooth during long cursive words.

---

### Part 3 — Easier Trackpad & Mouse Writing Controls
**Files:** `src/lib/keybindings.ts`, `src/hooks/useKeybindings.ts`, `src/hooks/useCanvasPointerEvents.ts`, `src/app/canvas/page.tsx`, `src/component/crazyToolbar.tsx`, `src/component/FeaturePanel.tsx`

1. **Glide-to-Write (`Hold W`)**
   - **Why:** Holding down a physical trackpad click while writing makes your finger tense and shaky.
   - **How it works:** Select the Pencil tool (`P`), **hold `W`**, and simply glide your finger across the trackpad (or move the mouse) without clicking. Release `W` to lift the pen.
2. **Ruled Writing Lines**
   - A **Writing Lines: On / Off** button in the Pencil properties panel shows light horizontal lines on the canvas so words stay level and evenly sized.
3. **Cleaner Pencil Panel**
   - When the Pencil tool or a freehand stroke is active, the side panel shows **Pen Style**, **Stabilizer**, and **Writing Lines** right at the top (and hides shape-only controls like Fill and Roughness).
   - You can also select an existing stroke and switch its **Pen Style** afterward.

---

### Part 4 — Handwriting to Text (AI Conversion)
**Files:** `src/lib/ink/rasterizeStrokes.ts`, `src/app/api/handwriting/route.ts`, `src/hooks/useCanvasActions.ts`, `src/component/crazyToolbar.tsx`, `src/app/canvas/page.tsx`, `src/lib/ink/handwriting.test.ts`

1. **One-click transcription for messy notes**
   - Select one or more handwritten strokes and click **To Text** in the left panel.
   - The app draws only those selected strokes onto a clean, high-contrast white image (so it works accurately in both Light and Dark mode), sends it to `/api/handwriting` (using the configured Vision LLM via `NVIDIA_API_KEY` or `OPENROUTER_API_KEY`), and replaces the strokes with an editable text element at the same spot.
   - Pressing `Ctrl+Z` undoes the conversion in one step and restores your original handwriting.

---

### Part 5 — Cursive & Mousepad Precision Upgrades
**Files:** `src/lib/ink/cursive.ts`, `src/lib/ink/cursive.test.ts`, `src/lib/ink/presets.ts`, `src/Store/store.ts`, `src/hooks/useCanvasPointerEvents.ts`, `src/component/ZoomWritePad.tsx`, `src/hooks/useCanvasActions.ts`, `src/component/crazyToolbar.tsx`, `src/app/canvas/page.tsx`

Writing cursive on a mousepad or trackpad is extra hard because a tiny finger movement jumps many pixels on screen, and surface friction causes sudden slips. We added six targeted fixes:

1. **Cursive Pen Style + Directional Nib Shading**
   - Selecting **Cursive** under **Pen Style** makes upward strokes slightly thinner and downward strokes slightly fuller—just like a fountain pen—while keeping tight loops (`e`, `a`, `o`) open instead of clogging shut.
2. **Stick-Slip Friction Guard & Click/Tail Trimming**
   - Clamps sudden single-frame jumps when your finger or mouse catches on a mousepad and then slides forward.
   - Trims tiny accidental hooks from pressing down and stray flicks when lifting your finger off the pad.
3. **Loop-Preserving Curve Smoothing (Savitzky-Golay + Catmull-Rom)**
   - Smooths shaky curves without shrinking tall loops (`l`, `h`, `t`, `g`, `y`), then fits fluid curves through the stroke points.
4. **Mousepad Speed Control (`1×`, `0.55×`, `0.35×`)**
   - Slowing **Mousepad Speed** down to `0.55×` or `0.35×` uses pointer-lock precision scaling (with a live virtual pen ring on screen) so a big, comfortable hand movement draws small, steady cursive without hitting screen edges.
5. **Cursive Zoom Pad (`2.5×` / `3.5×`) & 3-Line Guides**
   - Clicking **Open Cursive Zoom Pad** opens a wide, magnified writing strip with 3-line cursive guides (top line, dashed midline, solid baseline). As you reach the right side, **Auto →** automatically slides the strip forward so you can write long cursive words effortlessly.
   - Under **Writing Guides**, you can also turn on **3-Line** guides directly across the main canvas.
6. **One-Click "Tidy Cursive"**
   - Select any handwritten cursive strokes and click **Tidy Cursive** to level tilted baselines, gently unify letter slant, and smooth loops while keeping your real ink strokes (`Ctrl+Z` undoes in one step).

---

## Quick User Guide

1. Press **`P`** to pick the Pencil tool.
2. For **print notes**: choose **Fineliner** or **Ink Pen**, keep **Stabilizer** on **Med**, and turn on **Lined** guides if helpful.
3. For **cursive on a mousepad or trackpad**:
   - Pick **Cursive** under **Pen Style**.
   - Set **Mousepad Speed** to **0.55×** or **0.35×** (or open the **Cursive Zoom Pad** for large, easy writing).
   - Turn on **3-Line** guides to keep tall and short letters proportional.
   - Optionally **hold `W` and glide** on a trackpad to write without pressing down.
4. After writing, select your strokes and click **Tidy Cursive** to straighten and polish your ink, or **To Text** to convert them into typed text.

---

## Code Reference

| File | Responsibility |
| :--- | :--- |
| `src/lib/ink/oneEuroFilter.ts` | 1-Euro stabilizer, distance filter, corner-preserving smoothing, RDP point cleanup |
| `src/lib/ink/cursive.ts` | Stick-slip guard, click/tail trim, Savitzky-Golay, Catmull-Rom, nib shading, baseline/slant cleanup |
| `src/lib/ink/presets.ts` | `Fineliner`, `Ink Pen`, `Cursive`, and `Brush` options for `perfect-freehand` |
| `src/lib/ink/rasterizeStrokes.ts` | Computes freehand selection bounds and renders strokes to a crisp PNG for OCR |
| `src/app/api/handwriting/route.ts` | Backend API route that transcribes handwritten stroke images using a Vision LLM |
| `src/hooks/useCanvasPointerEvents.ts` | Coalesced capture, 1-Euro + stick-slip guard, precision gain mode, and `W` Glide-to-Write |
| `src/component/ZoomWritePad.tsx` | Magnified 2.5× / 3.5× cursive writing pad with 3-line guides and auto-advance |
| `src/hooks/useCanvasActions.ts` | `handleTidyCursive` and `handleConvertHandwritingToText` with single-step Undo |
| `src/lib/utils/drawingUtility/drawElement.ts` | Renders freehand strokes using the stroke's `penPreset` and completion state |
| `src/component/crazyToolbar.tsx` | Pen Style, Mousepad Speed, Stabilizer, Writing Guides, Zoom Pad, Tidy Cursive, and To Text controls |
| `src/app/canvas/page.tsx` | Renders ruled / 3-line cursive guides, virtual pen ring, Zoom Pad, and Glide-to-Write badge |
