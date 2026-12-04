import { describe, expect, it } from "vitest";
import { HANG_GHOST_WAIT_MS, HANG_HIT_TOLERANCE, HANG_RAY_NEIGHBOUR_BANDS } from "./christmas.hang.config";

describe("christmas hang config (MFW-107)", () => {
  it("HC-1 the hit tolerance is finite and in (0, 1e-3)", () => {
    expect(Number.isFinite(HANG_HIT_TOLERANCE)).toBe(true);
    expect(HANG_HIT_TOLERANCE).toBeGreaterThan(0);
    expect(HANG_HIT_TOLERANCE).toBeLessThan(1e-3);
  });

  it("HC-2 the neighbour band count is an integer >= 0", () => {
    expect(Number.isInteger(HANG_RAY_NEIGHBOUR_BANDS)).toBe(true);
    expect(HANG_RAY_NEIGHBOUR_BANDS).toBeGreaterThanOrEqual(0);
  });

  it("HC-3 the ghost wait is a finite positive integer of ms", () => {
    expect(Number.isInteger(HANG_GHOST_WAIT_MS)).toBe(true);
    expect(HANG_GHOST_WAIT_MS).toBeGreaterThan(0);
  });
});
