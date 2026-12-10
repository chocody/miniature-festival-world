// @vitest-environment node
import { describe, expect, it } from "vitest";
import { segmentDigitLayout, segmentTextWidth, SEGMENT_DIGIT_MASKS, type SegmentDigitSpec } from "./segmentDigits";

const SPEC: SegmentDigitSpec = { segmentLength: 0.6, thickness: 0.2, digitGap: 0.25 };

/** Bounding box of one bar: L × T lying, T × L upright. */
function extents(text: string) {
  const L = SPEC.segmentLength;
  const T = SPEC.thickness;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of segmentDigitLayout(text, SPEC)) {
    const hw = (p.vertical ? T : L) / 2;
    const hh = (p.vertical ? L : T) / 2;
    minX = Math.min(minX, p.x - hw);
    maxX = Math.max(maxX, p.x + hw);
    minY = Math.min(minY, p.y - hh);
    maxY = Math.max(maxY, p.y + hh);
  }
  return { minX, maxX, minY, maxY };
}

describe("segmentDigits (MFW-135)", () => {
  it("SD1 '2027' has 19 bars, width 3.95, the first is the top bar of the first 2", () => {
    const layout = segmentDigitLayout("2027", SPEC);
    expect(layout).toHaveLength(19);
    expect(segmentTextWidth("2027", SPEC)).toBeCloseTo(3.95, 12);
    expect(layout[0].x).toBeCloseTo(-1.575, 12);
    expect(layout[0].y).toBeCloseTo(1.3, 12);
    expect(layout[0].vertical).toBe(false);
    expect(Object.isFrozen(layout)).toBe(true);
    expect(Object.isFrozen(layout[0])).toBe(true);
  });

  it("SD2 the bars span x ±1.975 and y [0, 1.4]", () => {
    const e = extents("2027");
    expect(e.minX).toBeCloseTo(-1.975, 12);
    expect(e.maxX).toBeCloseTo(1.975, 12);
    expect(e.minY).toBeCloseTo(0, 12);
    expect(e.maxY).toBeCloseTo(1.4, 12);
  });

  it("SD3 '8' gives a..g in order; '1' gives two upright bars", () => {
    const L = SPEC.segmentLength;
    const T = SPEC.thickness;
    const eight = segmentDigitLayout("8", SPEC);
    expect(SEGMENT_DIGIT_MASKS["8"]).toBe("abcdefg");
    const want = [
      { x: 0, y: 2 * L + T / 2, vertical: false }, // a
      { x: L / 2, y: 1.5 * L + T / 2, vertical: true }, // b
      { x: L / 2, y: 0.5 * L + T / 2, vertical: true }, // c
      { x: 0, y: T / 2, vertical: false }, // d
      { x: -L / 2, y: 0.5 * L + T / 2, vertical: true }, // e
      { x: -L / 2, y: 1.5 * L + T / 2, vertical: true }, // f
      { x: 0, y: L + T / 2, vertical: false }, // g
    ];
    expect(eight).toHaveLength(7);
    eight.forEach((p, i) => {
      expect(p.x).toBeCloseTo(want[i].x, 12);
      expect(p.y).toBeCloseTo(want[i].y, 12);
      expect(p.vertical).toBe(want[i].vertical);
    });
    const one = segmentDigitLayout("1", SPEC);
    expect(one).toHaveLength(2);
    expect(one.every((p) => p.vertical)).toBe(true);
  });

  it("SD4 an empty or non-digit string throws RangeError", () => {
    for (const bad of ["", "20a7", "-1"]) {
      expect(() => segmentDigitLayout(bad, SPEC), bad).toThrow(RangeError);
      expect(() => segmentTextWidth(bad, SPEC), bad).toThrow(RangeError);
    }
  });
});
