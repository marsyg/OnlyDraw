import { describe, it, expect } from 'vitest';
import {
  CURSIVE_BAND_HEIGHT,
  CURSIVE_BASELINE_RATIO,
  LINED_SPACING,
  alignWordGroupToGuide,
  autoAlignStrokeToGuides,
  clusterStrokesIntoWords,
  detectWordBaselineY,
  getNearestGuideBaselineY,
  isAccessoryStroke,
} from './guideAlign';
import type { StrokeTuple } from './oneEuroFilter';

describe('Guide-rule baseline & word alignment', () => {
  it('computes exact nearest guide baseline for lined and 3-line cursive guides', () => {
    expect(getNearestGuideBaselineY(46, 'lined')).toBe(LINED_SPACING);
    expect(getNearestGuideBaselineY(84, 'lined')).toBe(LINED_SPACING * 2);

    const firstCursiveBase = CURSIVE_BAND_HEIGHT * CURSIVE_BASELINE_RATIO;
    expect(getNearestGuideBaselineY(firstCursiveBase + 5, 'cursive')).toBeCloseTo(
      firstCursiveBase,
      4
    );
  });

  it('detects true baseline while ignoring descenders like g or y', () => {
    // 5 horizontal segments sitting at y=100, plus 1 descender dipping to y=130
    const wordWithDescender: StrokeTuple[] = [
      [0, 80, 0.5],
      [10, 100, 0.5],
      [20, 80, 0.5],
      [30, 100, 0.5],
      [40, 80, 0.5],
      [50, 100, 0.5],
      [60, 80, 0.5],
      [70, 130, 0.5], // descender tail
      [80, 100, 0.5],
    ];
    const detected = detectWordBaselineY([wordWithDescender]);
    expect(detected).toBeGreaterThanOrEqual(98);
    expect(detected).toBeLessThanOrEqual(105);
  });

  it('clusters nearby strokes into words and keeps i-dots attached to their parent word', () => {
    const wordBody: StrokeTuple[] = [
      [10, 100, 0.5],
      [30, 80, 0.5],
      [50, 100, 0.5],
    ];
    const iDot: StrokeTuple[] = [
      [29, 68, 0.5],
      [31, 68, 0.5],
    ];
    const secondWord: StrokeTuple[] = [
      [120, 100, 0.5],
      [150, 80, 0.5],
    ];

    expect(isAccessoryStroke(iDot)).toBe(true);
    expect(isAccessoryStroke(wordBody)).toBe(false);

    const clusters = clusterStrokesIntoWords([
      { item: 'body', points: wordBody },
      { item: 'dot', points: iDot },
      { item: 'word2', points: secondWord },
    ]);

    expect(clusters).toHaveLength(2);
    expect(clusters[0].map((m) => m.item)).toEqual(['body', 'dot']);
    expect(clusters[1].map((m) => m.item)).toEqual(['word2']);
  });

  it('snaps a word and its attached i-dot together onto the nearest cursive baseline', () => {
    const firstCursiveBase = CURSIVE_BAND_HEIGHT * CURSIVE_BASELINE_RATIO; // ~51.68
    const body: StrokeTuple[] = [
      [0, 38, 0.5],
      [20, 62, 0.5],
      [40, 38, 0.5],
      [60, 62, 0.5],
    ];
    const dot: StrokeTuple[] = [
      [39, 26, 0.5],
      [41, 26, 0.5],
    ];

    const [alignedBody, alignedDot] = alignWordGroupToGuide([body, dot], 'cursive', {
      straighten: true,
      normalizeHeight: false,
      normalizeSlant: false,
    });

    const newBase = detectWordBaselineY([alignedBody]);
    expect(newBase).toBeCloseTo(firstCursiveBase, 1);
    // Dot should remain ~12-16px above the word body, not snapped down to baseline
    expect(alignedDot[0][1]).toBeLessThan(alignedBody[0][1]);
  });

  it('does not pull an i-dot onto the baseline during live auto-align when a parent word exists', () => {
    const parentWord: StrokeTuple[] = [
      [10, 30, 0.5],
      [40, 44, 0.5],
      [70, 30, 0.5],
    ];
    const dot: StrokeTuple[] = [
      [39, 18, 0.5],
      [41, 18, 0.5],
    ];

    const result = autoAlignStrokeToGuides(dot, [parentWord], 'lined');
    expect(result).toEqual(dot);
  });
});
