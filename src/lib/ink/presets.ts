import type { StrokeOptions } from 'perfect-freehand';

export type PenPreset = 'fineliner' | 'pen' | 'cursive' | 'brush';

export interface PenPresetMeta {
  id: PenPreset;
  label: string;
  description: string;
}

export const PEN_PRESETS: PenPresetMeta[] = [
  {
    id: 'fineliner',
    label: 'Fineliner',
    description: 'Uniform ballpoint line — crispest for small print text',
  },
  {
    id: 'pen',
    label: 'Ink Pen',
    description: 'Light natural ink taper without thinning away short letters',
  },
  {
    id: 'cursive',
    label: 'Cursive',
    description: 'Directional nib shading + loop smoothing for flowing cursive',
  },
  {
    id: 'brush',
    label: 'Brush',
    description: 'Expressive variable-width strokes for sketching and calligraphy',
  },
];

export function getFreehandStrokeOptions(params: {
  strokeWidth: number;
  penPreset?: PenPreset;
  pathLength: number;
  isComplete?: boolean;
}): StrokeOptions {
  const baseWidth = Math.max(1, params.strokeWidth || 2);
  const preset: PenPreset = params.penPreset || 'pen';
  const last = params.isComplete !== false;

  if (preset === 'fineliner') {
    return {
      size: Math.max(1.8, baseWidth * 1.6),
      thinning: 0,
      smoothing: 0.65,
      streamline: 0.55,
      simulatePressure: false,
      easing: (t: number) => t,
      start: { taper: 0, easing: (t: number) => t, cap: true },
      end: { taper: 0, easing: (t: number) => t, cap: true },
      last,
    };
  }

  if (preset === 'cursive') {
    const size = Math.max(2, baseWidth * 1.85);
    return {
      size,
      thinning: 0.42,
      smoothing: 0.72,
      streamline: 0.6,
      simulatePressure: false,
      easing: (t: number) => t,
      start: { taper: 0, easing: (t: number) => t, cap: true },
      end: { taper: Math.min(size * 1.5, params.pathLength * 0.1), easing: (t: number) => t, cap: true },
      last,
    };
  }

  if (preset === 'brush') {
    const size = baseWidth * 2;
    const endTaper = Math.min(size * 6, params.pathLength * 0.35);
    return {
      size,
      thinning: 0.45,
      smoothing: 0.55,
      streamline: 0.5,
      simulatePressure: true,
      easing: (t: number) => t,
      start: { taper: 0, easing: (t: number) => t, cap: true },
      end: { taper: endTaper, easing: (t: number) => t, cap: true },
      last,
    };
  }

  // Default: 'pen' — tuned for readable mouse/trackpad handwriting
  return {
    size: Math.max(1.8, baseWidth * 1.75),
    thinning: 0.16,
    smoothing: 0.65,
    streamline: 0.55,
    simulatePressure: true,
    easing: (t: number) => t,
    start: { taper: 0, easing: (t: number) => t, cap: true },
    end: { taper: 0, easing: (t: number) => t, cap: true },
    last,
  };
}
