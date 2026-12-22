import { describe, expect, it } from "vitest";
import { NEW_YEAR_SHOOTING_STAR_MOTION as M, NEW_YEAR_SHOOTING_STAR_TAP as TAP } from "@/config/events/newYear.shootingStar.config";
import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import {
  catchShootingStar,
  createShootingStar,
  dismissShootingStar,
  startShootingStar,
  stepShootingStar,
  tapsShootingStar,
} from "./shootingStar";

function crossing() {
  const s = createShootingStar();
  Object.assign(s.path, { x0: 100, y0: 100, dx: 200, dy: 0, bow: 0 });
  startShootingStar(s, 0);
  return s;
}

describe("shooting star life (MFW-176)", () => {
  it("SL1 crosses in a second or two, lights up, burns out and then asks for nothing", () => {
    expect(M.crossMs).toBeGreaterThanOrEqual(1_000);
    expect(M.crossMs).toBeLessThanOrEqual(2_000);
    const s = crossing();
    expect(stepShootingStar(s, 0, false, M)).toBe(true);
    expect(s.glow).toBe(0);
    expect(stepShootingStar(s, M.crossMs / 2, false, M)).toBe(true);
    expect(s).toMatchObject({ headU: 0.5, glow: 1 });
    expect(s.tailU).toBeCloseTo(0.5 - M.tailMs / M.crossMs);
    stepShootingStar(s, M.crossMs - 1, false, M);
    expect(s.glow).toBeLessThan(0.01);
    expect(stepShootingStar(s, M.crossMs, false, M)).toBe(false);
    expect(s).toMatchObject({ phase: "idle", glow: 0 });
    expect(stepShootingStar(s, M.crossMs + 1, false, M)).toBe(false);
  });

  it("SL2 a tapped star stays where it is, waits without frames, and goes when the wish is found", () => {
    const s = crossing();
    stepShootingStar(s, 900, false, M);
    const { headU } = s;
    catchShootingStar(s, 900);
    expect(stepShootingStar(s, 900 + M.catchMs / 2, true, M)).toBe(true);
    expect(stepShootingStar(s, 900 + M.catchMs, true, M)).toBe(false);
    expect(s).toMatchObject({ phase: "caught", headU, tailU: headU, glow: 1, scale: M.caughtScale });
    expect(stepShootingStar(s, 5_000, true, M)).toBe(false);
    expect(stepShootingStar(s, 5_100, false, M)).toBe(true);
    expect(stepShootingStar(s, 5_100 + M.dismissMs / 2, false, M)).toBe(true);
    expect(s.glow).toBeCloseTo(0.5);
    expect(stepShootingStar(s, 5_100 + M.dismissMs, false, M)).toBe(false);
    expect(s.phase).toBe("idle");
  });

  it("SL3 a closed gate sends it away quickly, once", () => {
    const s = crossing();
    stepShootingStar(s, 900, false, M);
    dismissShootingStar(s, 900);
    dismissShootingStar(s, 1_000); // already leaving
    expect(stepShootingStar(s, 900 + M.dismissMs - 1, false, M)).toBe(true);
    expect(stepShootingStar(s, 900 + M.dismissMs, false, M)).toBe(false);
    catchShootingStar(s, 2_000);
    dismissShootingStar(s, 2_000);
    expect(s.phase).toBe("idle");
  });

  it("SL4 the touch target is generous, moves with the star, and is there only while it crosses", () => {
    expect(2 * TAP.radius).toBeGreaterThan(2 * MIN_TOUCH_TARGET_PX);
    const s = crossing();
    const half = M.crossMs / 2; // head at x = 200
    expect(tapsShootingStar(s, half, 200, 140, TAP, M)).toBe(true);
    expect(tapsShootingStar(s, half, 100, 100, TAP, M)).toBe(false);
    expect(tapsShootingStar(s, 0, 100, 100, TAP, M)).toBe(true);
    expect(tapsShootingStar(s, M.crossMs, 300, 100, TAP, M)).toBe(false);
    catchShootingStar(s, half);
    expect(tapsShootingStar(s, half, 200, 100, TAP, M)).toBe(false);
    expect(tapsShootingStar(createShootingStar(), 0, 0, 0, TAP, M)).toBe(false);
  });
});
