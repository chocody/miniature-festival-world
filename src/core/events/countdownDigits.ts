import type { CountdownParts } from "./countdown";

/** The constellation digits of the New Year countdown (MFW-171). Pure: shapes, star targets, the glide between two shapes, widths. */
export type StarPoint = readonly [x: number, y: number];

/** Every shape sits in a box 1 wide and this tall (y down); a "4" pokes out by 0.05. */
export const DIGIT_BOX_HEIGHT = 1.6;
/** Distance between two digits of one group, in box widths. */
export const DIGIT_ADVANCE = 1.36;

/** Points of 0-9 (owner-approved design A), joined in order by one line. A repeated point closes a loop. */
export const DIGIT_SHAPES: readonly (readonly StarPoint[])[] = Object.freeze([
  [[0.5, 0], [1, 0.4], [1, 1.2], [0.5, 1.6], [0, 1.2], [0, 0.4], [0.5, 0]],
  [[0.2, 0.35], [0.6, 0], [0.6, 0.8], [0.6, 1.6]],
  [[0, 0.38], [0.45, 0], [0.95, 0.35], [0.72, 0.9], [0, 1.6], [1, 1.6]],
  [[0, 0.2], [0.55, 0], [0.95, 0.38], [0.45, 0.76], [1, 1.18], [0.5, 1.6], [0, 1.4]],
  [[0.78, 1.6], [0.78, 0.8], [0.78, 0], [0, 1.1], [1.05, 1.1]],
  [[0.95, 0], [0.14, 0], [0.08, 0.7], [0.6, 0.62], [1, 1.08], [0.62, 1.58], [0, 1.42]],
  [[0.8, 0], [0.25, 0.5], [0, 1.1], [0.45, 1.6], [0.98, 1.2], [0.6, 0.76], [0, 1.1]],
  [[0, 0], [1, 0], [0.62, 0.8], [0.35, 1.6]],
  [[0.5, 0.75], [0.05, 0.38], [0.5, 0], [0.95, 0.38], [0.5, 0.75], [1, 1.2], [0.5, 1.6], [0, 1.2], [0.5, 0.75]],
  [[1, 0.5], [0.5, 0.85], [0.02, 0.45], [0.5, 0], [1, 0.5], [0.8, 1.1], [0.3, 1.6]],
] as const);

/** Every digit is drawn with this many stars, so any shape can glide into any other. */
export const DIGIT_STAR_COUNT = Math.max(...DIGIT_SHAPES.map((s) => s.length));

export interface DigitStar {
  readonly x: number;
  readonly y: number;
  /** 1 = a visible star; 0 = a spare one, stacked under the last point or closing a loop. */
  readonly lit: number;
}

/** The DIGIT_STAR_COUNT stars of `digit`; spare stars wait, unlit, on the last point. */
export function digitStars(digit: number): readonly DigitStar[] {
  const shape = DIGIT_SHAPES[digit];
  if (shape === undefined) throw new RangeError(`digit must be an integer 0-9, got ${digit}`);
  return Array.from({ length: DIGIT_STAR_COUNT }, (_, i) => {
    const [x, y] = shape[Math.min(i, shape.length - 1)];
    const first = shape.findIndex((p) => p[0] === x && p[1] === y);
    return { x, y, lit: first === i ? 1 : 0 };
  });
}

/** Stars on the way from one shape to another; `t` 0..1, exact at both ends. */
export function mixDigitStars(from: readonly DigitStar[], to: readonly DigitStar[], t: number): readonly DigitStar[] {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const mix = (a: number, b: number) => a + (b - a) * t;
  return to.map((b, i) => ({ x: mix(from[i].x, b.x), y: mix(from[i].y, b.y), lit: mix(from[i].lit, b.lit) }));
}

const round = (n: number) => Math.round(n * 1000) / 1000;
/** The line through the stars, as an SVG `points` value. */
export const digitLine = (stars: readonly DigitStar[]): string => stars.map((s) => `${round(s.x)},${round(s.y)}`).join(" ");
export const starTransform = (star: DigitStar, scale = 1): string =>
  `translate(${round(star.x)} ${round(star.y)}) scale(${round(scale)})`;

/** Hours (days folded in, so they can pass 99), minutes and seconds. */
export function countdownClock(parts: CountdownParts): { readonly hours: number; readonly minutes: number; readonly seconds: number } {
  return { hours: parts.days * 24 + parts.hours, minutes: parts.minutes, seconds: parts.seconds };
}

/** The digits of a whole number, padded with zeros to at least `minDigits`. */
export const splitDigits = (value: number, minDigits = 2): readonly number[] => [...String(value).padStart(minDigits, "0")].map(Number);

/** Width of a row of digit groups divided by the digit height; `groupGap` is a fraction of that height. */
export function digitRowRatio(groupLengths: readonly number[], groupGap: number): number {
  const digits = groupLengths.reduce((sum, n) => sum + ((n - 1) * DIGIT_ADVANCE + 1) / DIGIT_BOX_HEIGHT, 0);
  return digits + groupGap * (groupLengths.length - 1);
}
