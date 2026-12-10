// @vitest-environment node
import { describe, expect, it } from "vitest";
import { estimateServerClockOffsetMs, pickServerClockOffsetMs } from "./serverClock";

describe("estimateServerClockOffsetMs", () => {
  const T = Date.parse("2026-11-24T12:00:05.000Z");
  it("uses the request midpoint", () => {
    expect(estimateServerClockOffsetMs("2026-11-24T12:00:10.000Z", T - 200, T + 200)).toBe(5000);
  });
  it("returns 0 for bad input", () => {
    expect(estimateServerClockOffsetMs("not a date", T, T)).toBe(0);
    expect(estimateServerClockOffsetMs("2026-11-24T12:00:10.000Z", NaN, T)).toBe(0);
  });
});

describe("pickServerClockOffsetMs", () => {
  it("SK1 lowest RTT wins", () => {
    expect(
      pickServerClockOffsetMs([
        { offsetMs: 10, rttMs: 300 },
        { offsetMs: 20, rttMs: 50 },
        { offsetMs: 30, rttMs: 200 },
      ]),
    ).toBe(20);
  });
  it("SK2 ties go to the earliest", () => {
    expect(
      pickServerClockOffsetMs([
        { offsetMs: 1, rttMs: 80 },
        { offsetMs: 2, rttMs: 80 },
      ]),
    ).toBe(1);
  });
  it("SK3 no usable sample is null", () => {
    expect(pickServerClockOffsetMs([null, null, null])).toBeNull();
    expect(pickServerClockOffsetMs([])).toBeNull();
    expect(pickServerClockOffsetMs([{ offsetMs: NaN, rttMs: 1 }, { offsetMs: 7, rttMs: 90 }])).toBe(7);
    expect(pickServerClockOffsetMs([{ offsetMs: NaN, rttMs: 1 }])).toBeNull();
  });
});
