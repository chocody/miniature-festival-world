import { describe, expect, it } from "vitest";
import { countdownParts } from "./countdown";
import {
  countdownClock,
  DIGIT_BOX_HEIGHT,
  DIGIT_SHAPES,
  DIGIT_STAR_COUNT,
  digitLine,
  digitRowRatio,
  digitStars,
  mixDigitStars,
  splitDigits,
  starTransform,
} from "./countdownDigits";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

describe("countdown digits (MFW-171)", () => {
  it("DG1 ten different shapes of at least four points, as tall as the box", () => {
    expect(DIGIT_SHAPES).toHaveLength(10);
    expect(new Set(DIGIT_SHAPES.map((s) => JSON.stringify(s))).size).toBe(10);
    DIGIT_SHAPES.forEach((shape, digit) => {
      expect(shape.length, String(digit)).toBeGreaterThanOrEqual(4);
      for (const [x, y] of shape) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1.05);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(DIGIT_BOX_HEIGHT);
      }
      const ys = shape.map((p) => p[1]);
      expect(Math.max(...ys) - Math.min(...ys), String(digit)).toBeGreaterThan(DIGIT_BOX_HEIGHT - 0.05);
    });
  });

  it("DG2 every digit has the same number of stars; each point is lit once and the spares wait on the last point", () => {
    expect(DIGIT_STAR_COUNT).toBe(9);
    for (const d of DIGITS) {
      const stars = digitStars(d);
      expect(stars).toHaveLength(DIGIT_STAR_COUNT);
      const lit = stars.filter((s) => s.lit === 1).map((s) => `${s.x},${s.y}`);
      expect(new Set(lit).size).toBe(lit.length);
      expect(new Set(lit)).toEqual(new Set(DIGIT_SHAPES[d].map((p) => p.join(","))));
      const [x, y] = DIGIT_SHAPES[d].at(-1)!;
      for (const s of stars.slice(DIGIT_SHAPES[d].length)) expect(s).toEqual({ x, y, lit: 0 });
    }
    for (const bad of [-1, 10, 1.5, NaN]) expect(() => digitStars(bad)).toThrow(RangeError);
  });

  it("DG3 the glide is exact at both ends and in between half way", () => {
    const [from, to] = [digitStars(8), digitStars(1)];
    expect(mixDigitStars(from, to, 0)).toBe(from);
    expect(mixDigitStars(from, to, 1)).toBe(to);
    mixDigitStars(from, to, 0.5).forEach((s, i) => {
      expect(s.x).toBeCloseTo((from[i].x + to[i].x) / 2, 10);
      expect(s.y).toBeCloseTo((from[i].y + to[i].y) / 2, 10);
      expect(s.lit).toBeCloseTo((from[i].lit + to[i].lit) / 2, 10);
    });
  });

  it("DG4 SVG values", () => {
    expect(digitLine(digitStars(7))).toMatch(/^0,0 1,0 0\.62,0\.8 0\.35,1\.6( 0\.35,1\.6){5}$/);
    expect(starTransform({ x: 1 / 3, y: 1, lit: 1 })).toBe("translate(0.333 1) scale(1)");
  });

  it("DG5 the split: days fold into hours, which may pass 99; at least two digits", () => {
    const clock = (s: number) => countdownClock(countdownParts(s * 1000));
    expect(clock(2 * 86_400 + 7 * 3600 + 12 * 60 + 34)).toEqual({ hours: 55, minutes: 12, seconds: 34 });
    expect(clock(9 * 86_400 + 12 * 3600)).toEqual({ hours: 228, minutes: 0, seconds: 0 });
    expect(clock(61)).toEqual({ hours: 0, minutes: 1, seconds: 1 });
    expect(splitDigits(0)).toEqual([0, 0]);
    expect(splitDigits(7)).toEqual([0, 7]);
    expect(splitDigits(55)).toEqual([5, 5]);
    expect(splitDigits(228)).toEqual([2, 2, 8]);
  });

  it("DG6 the row's width in digit heights", () => {
    expect(digitRowRatio([1], 0.6)).toBeCloseTo(1 / 1.6, 10);
    expect(digitRowRatio([2, 2], 0.6)).toBeCloseTo((2 * 2.36) / 1.6 + 0.6, 10);
    expect(digitRowRatio([3, 2, 2], 0.6)).toBeCloseTo((3.72 + 2 * 2.36) / 1.6 + 1.2, 10);
  });
});
