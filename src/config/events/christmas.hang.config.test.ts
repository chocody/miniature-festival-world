import { describe, expect, it } from "vitest";
import { RELEASE_SCENE_WATCHDOG_MS } from "@/config/ritual.config";
import {
  CHRISTMAS_HANG_MOTION,
  CHRISTMAS_HANG_SPARKLE_LOOK,
  HANG_GHOST_WAIT_MS,
  HANG_HIT_TOLERANCE,
  HANG_RAY_NEIGHBOUR_BANDS,
} from "./christmas.hang.config";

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

  it("HC-4 the MFW-108 motion and sparkle values are finite and frozen; durations are integers > 0 (DRAFT)", () => {
    const M = CHRISTMAS_HANG_MOTION;
    for (const o of [M, M.flight, M.move, M.swing, CHRISTMAS_HANG_SPARKLE_LOOK]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
    for (const group of [M.flight, M.move, M.swing, CHRISTMAS_HANG_SPARKLE_LOOK]) {
      for (const v of Object.values(group)) expect(Number.isFinite(v)).toBe(true);
    }
    for (const d of [
      M.flight.durationMs,
      M.move.durationMs,
      M.swing.durationMs,
      M.swing.periodMs,
      M.swing.decayMs,
      CHRISTMAS_HANG_SPARKLE_LOOK.durationMs,
      CHRISTMAS_HANG_SPARKLE_LOOK.reducedMotionHoldMs,
    ]) {
      expect(Number.isInteger(d) && d > 0).toBe(true);
    }
  });

  it("HC-5 flight + move + swing fit inside the release watchdog", () => {
    const M = CHRISTMAS_HANG_MOTION;
    expect(M.flight.durationMs + M.move.durationMs + M.swing.durationMs).toBeLessThan(RELEASE_SCENE_WATCHDOG_MS);
  });

  it("HC-6 the sparkle ends within the swing; the reduced-motion hold is > 0", () => {
    expect(CHRISTMAS_HANG_SPARKLE_LOOK.durationMs).toBeLessThanOrEqual(CHRISTMAS_HANG_MOTION.swing.durationMs);
    expect(CHRISTMAS_HANG_SPARKLE_LOOK.reducedMotionHoldMs).toBeGreaterThan(0);
  });
});
