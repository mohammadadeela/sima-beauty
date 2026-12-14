// The Sima wordmark as plain drawing data, shared by the SVG logo and the
// labels printed on the 3D products. Coordinates are in a 156 × 70 box.

export const WORDMARK_SIZE = { width: 156, height: 70 } as const;
export const WORDMARK_STROKE = 7.5;

/** S, the stem of the i, and the stem of the a: drawn as round-capped strokes. */
export const WORDMARK_STROKES = [
  "M30 29 C28 23 22 20 17 20 C10 20 6 24 6 30 C6 37 12 39 18 40 C24 41 30 44 30 50 C30 56 25 60 17 60 C11 60 6 57 4 52",
  "M44 23 V60",
  "M150 23 V60",
];
/** the bowl of the a (stroked) and the dot of the i (filled) */
export const WORDMARK_RING = { cx: 134, cy: 40, r: 16 };
export const WORDMARK_DOT = { cx: 44, cy: 8, r: 4.8 };

/** The "m": a pair of lips, filled. */
export const LIPS_PATHS = [
  "M58 40 C62 30 68 19 75 19 C80 19 83 23 86 27 C89 23 92 19 97 19 C104 19 110 30 114 40 C104 36.5 96 36.5 86 38.5 C76 36.5 68 36.5 58 40 Z",
  "M60 44 C70 41 78 42 86 43.5 C94 42 102 41 112 44 C106 56 96 63 86 63 C76 63 66 56 60 44 Z",
];
export const LIPS_SHINE = "M71 51 C76 55 84 56 90 55";
