// @vitest-environment node
import { describe, expect, it } from "vitest";
import { describeBandGauge } from "./bandGaugeModel";

describe("describeBandGauge (MFW-110)", () => {
  it("BG1 newest band is the bottom", () => {
    expect(describeBandGauge(12, 12, [])).toEqual({ bandCount: 12, band: 12, thumbFraction: 1, marks: [] });
  });
  it("BG2/BG3 star band is the top, the middle is 0.5", () => {
    expect(describeBandGauge(12, 1, [])!.thumbFraction).toBe(0);
    expect(describeBandGauge(5, 3, [])!.thumbFraction).toBe(0.5);
  });
  it("BG4 null without two bands or a current band", () => {
    expect(describeBandGauge(1, 1, [1])).toBeNull();
    expect(describeBandGauge(null, 1, [])).toBeNull();
    expect(describeBandGauge(null, null, [])).toBeNull();
    expect(describeBandGauge(12, null, [3])).toBeNull();
  });
  it("BG5 marks: valid, unique, ascending", () => {
    const m = describeBandGauge(12, 12, [9, 3, 3, 0, 13, 2.5, -1])!;
    expect(m.marks.map((x) => x.band)).toEqual([3, 9]);
    expect(m.marks[0].fraction).toBeCloseTo(2 / 11, 10);
    expect(m.marks[1].fraction).toBeCloseTo(8 / 11, 10);
  });
  it("BG6 a stale count below the current band does not break it", () => {
    const m = describeBandGauge(3, 5, [])!;
    expect(m.bandCount).toBe(5);
    expect(m.thumbFraction).toBe(1);
  });
  it("BG7 invalid input gives null and does not throw", () => {
    expect(describeBandGauge(0, 1, [])).toBeNull();
    expect(describeBandGauge(2.5, 1, [])).toBeNull();
    expect(describeBandGauge(5, 0, [])).toBeNull();
    expect(describeBandGauge(5, 1.5, [])).toBeNull();
  });
  it("BG8 frozen result, input untouched", () => {
    const owned = [9, 3, 3];
    const m = describeBandGauge(12, 5, owned)!;
    expect(Object.isFrozen(m)).toBe(true);
    expect(Object.isFrozen(m.marks)).toBe(true);
    expect(owned).toEqual([9, 3, 3]);
  });
});
