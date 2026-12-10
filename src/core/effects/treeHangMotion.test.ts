// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_HANG_MOTION } from "@/config/events/christmas.hang.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { NEW_YEAR_STAR_MOTION } from "@/config/events/newYear.flight.config";
import { skySlots } from "@/core/world/constellationSky";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { slotsOfBand } from "@/core/world/growingTree";
import { sameSkyGhost, type SkyGhost } from "@/core/world/skySend";
import {
  createHangMotionFrame,
  createHangMotionState,
  resetHangMotion,
  sameTreeSlot,
  stepHangMotion,
  syncHangMotion,
  type HangMotionFrame,
  type HangMotionState,
} from "./treeHangMotion";

const CFG = CHRISTMAS_HANG_MOTION;
const slots = slotsOfBand(CHRISTMAS_TREE, 3);
const a = slots[0];
const b = slots[slots.length - 1];
const FLIGHT = CFG.flight.durationMs;
const MOVE = CFG.move.durationMs;
const SWING = CFG.swing.durationMs;

/** A motion resting on `a` (flight + swing done) at time `t`. */
function restingOnA(t0 = 1000): { m: HangMotionState; out: HangMotionFrame; t: number } {
  const m = createHangMotionState();
  const out = createHangMotionFrame();
  syncHangMotion(m, 1, a, t0, false);
  stepHangMotion(m, t0 + FLIGHT, CFG, false, out);
  stepHangMotion(m, t0 + FLIGHT + SWING, CFG, false, out);
  expect(m.phase).toBe("rest");
  return { m, out, t: t0 + FLIGHT + SWING };
}

describe("treeHangMotion (MFW-108)", () => {
  it("HFL1 a new attempt starts the flight from outward / lift", () => {
    const m = createHangMotionState();
    expect(m.attempt).toBe(-1);
    expect(syncHangMotion(m, 1, a, 1000, false)).toBe(false);
    expect(m.phase).toBe("flight");
    const f = stepHangMotion(m, 1000, CFG, false, createHangMotionFrame());
    expect(f.out).toBe(CFG.flight.outward);
    expect(f.up).toBe(CFG.flight.lift);
    expect(f.swingRad).toBe(0);
    expect(f.animating).toBe(true);
    expect(f.arrived).toBe(false);
  });

  it("HFL2 the flight eases in to 0 and arrives exactly once; touched down from then on", () => {
    const m = createHangMotionState();
    const out = createHangMotionFrame();
    syncHangMotion(m, 1, a, 0, false);
    let last = Infinity;
    let arrivals = 0;
    for (let i = 1; i <= 10; i++) {
      const f = stepHangMotion(m, (i / 10) * FLIGHT, CFG, false, out);
      expect(f.out).toBeLessThan(last);
      last = f.out;
      if (f.arrived) arrivals++;
      expect(m.touchedDown).toBe(i === 10);
    }
    expect(last).toBe(0);
    expect(arrivals).toBe(1);
    expect(m.phase).toBe("swing");
    stepHangMotion(m, FLIGHT + 10, CFG, false, out);
    expect(out.arrived).toBe(false);
    expect(m.touchedDown).toBe(true);
  });

  it("HFL3 the swing is bounded, decays and ends at rest", () => {
    const m = createHangMotionState();
    const out = createHangMotionFrame();
    syncHangMotion(m, 1, a, 0, false);
    stepHangMotion(m, FLIGHT, CFG, false, out);
    let peakA = 0;
    let peakB = 0;
    for (let age = 0; age < SWING; age += 10) {
      stepHangMotion(m, FLIGHT + age, CFG, false, out);
      expect(Math.abs(out.swingRad)).toBeLessThanOrEqual(CFG.swing.amplitudeRad);
      if (age < SWING / 2) peakA = Math.max(peakA, Math.abs(out.swingRad));
      else peakB = Math.max(peakB, Math.abs(out.swingRad));
      expect(out.animating).toBe(true);
    }
    expect(peakB).toBeLessThan(peakA);
    stepHangMotion(m, FLIGHT + SWING, CFG, false, out);
    expect(m.phase).toBe("rest");
    expect(out.swingRad).toBe(0);
    expect(out.animating).toBe(false);
  });

  it("HFL4 a server move after arrival hops from the landing to the new slot, then swings", () => {
    const { m, out, t } = restingOnA();
    expect(syncHangMotion(m, 1, b, t, false)).toBe(false);
    expect(m.phase).toBe("move");
    expect(m.moves).toBe(1);
    expect(m.from).toBe(a);
    stepHangMotion(m, t, CFG, false, out);
    expect(out.blend).toBe(0);
    expect(out.from).toBe(a);
    stepHangMotion(m, t + MOVE / 2, CFG, false, out);
    expect(out.blend).toBe(0.5);
    expect(out.up).toBe(CFG.move.hopHeight);
    expect(out.arrived).toBe(false);
    stepHangMotion(m, t + MOVE, CFG, false, out);
    expect(out.blend).toBe(1);
    expect(out.arrived).toBe(true);
    expect(out.from).toBeNull();
    expect(m.phase).toBe("swing");
    expect(m.slot).toBe(b);
  });

  it("HFL5 instant (reduced motion): at rest at once, an instant move does not count, steps are the rest frame", () => {
    const m = createHangMotionState();
    const out = createHangMotionFrame();
    expect(syncHangMotion(m, 1, a, 0, true)).toBe(true);
    expect(m.phase).toBe("rest");
    expect(m.touchedDown).toBe(true);
    expect(syncHangMotion(m, 1, b, 10, true)).toBe(true);
    expect(m.slot).toBe(b);
    expect(m.moves).toBe(0);
    expect(stepHangMotion(m, 20, CFG, true, out)).toEqual(createHangMotionFrame());
    // instant mid-flight with a pending move → at rest on the pending slot
    const f = createHangMotionState();
    syncHangMotion(f, 2, a, 0, false);
    syncHangMotion(f, 2, b, 100, false);
    expect(f.next).toBe(b);
    stepHangMotion(f, 200, CFG, true, out);
    expect(f.phase).toBe("rest");
    expect(f.slot).toBe(b);
    expect(f.next).toBeNull();
    expect(f.touchedDown).toBe(true);
    expect(out.animating).toBe(false);
  });

  it("HFL6 a copy within 1e-12 is the same slot (no move); null never matches", () => {
    const { m, t } = restingOnA();
    const copy = { ...a, angleDeg: a.angleDeg + 1e-12 };
    expect(sameTreeSlot(a, copy)).toBe(true);
    expect(syncHangMotion(m, 1, copy, t, false)).toBe(false);
    expect(m.phase).toBe("rest");
    expect(m.moves).toBe(0);
    expect(sameTreeSlot(a, null)).toBe(false);
    expect(sameTreeSlot(null, null)).toBe(false);
    expect(sameTreeSlot(a, b)).toBe(false);
  });

  it("HFL7 a move during the flight starts at the flight end without arriving; one arrival, at the move end", () => {
    const m = createHangMotionState();
    const out = createHangMotionFrame();
    syncHangMotion(m, 1, a, 0, false);
    syncHangMotion(m, 1, b, FLIGHT / 2, false);
    expect(m.phase).toBe("flight");
    expect(m.next).toBe(b);
    // The flight stays on the landing while the move waits (no jump to the new slot mid-flight).
    stepHangMotion(m, FLIGHT / 2, CFG, false, out);
    expect(out.from).toBe(a);
    expect(out.blend).toBe(0);
    let arrivals = 0;
    stepHangMotion(m, FLIGHT, CFG, false, out);
    expect(out.arrived).toBe(false);
    expect(m.phase).toBe("move");
    expect(m.moves).toBe(1);
    expect(m.from).toBe(a);
    for (let t = FLIGHT; t <= FLIGHT + MOVE; t += 50) {
      stepHangMotion(m, t, CFG, false, out);
      if (out.arrived) arrivals++;
    }
    expect(arrivals).toBe(1);
    expect(m.phase).toBe("swing");
  });

  it("HFL8 a null slot changes nothing; reset keeps the attempt; step returns its out", () => {
    const m = createHangMotionState();
    syncHangMotion(m, 3, a, 0, false);
    const before = { ...m };
    expect(syncHangMotion(m, 3, null, 100, false)).toBe(false);
    expect(m).toEqual(before);
    resetHangMotion(m);
    expect(m.phase).toBe("idle");
    expect(m.attempt).toBe(3);
    expect(m.slot).toBeNull();
    expect(m.touchedDown).toBe(false);
    const out = createHangMotionFrame();
    expect(stepHangMotion(m, 200, CFG, false, out)).toBe(out);
  });
});

describe("treeHangMotion generic over the slot (MFW-142)", () => {
  const S = skySlots(NEW_YEAR_SKY);
  const g6: SkyGhost = { zone: 6, slot: S[2] };
  const cfg = NEW_YEAR_STAR_MOTION;

  it("SFL1 a sky ghost: flight, no move for a copy, a move to another slot, swing, rest; a move during the flight is queued", () => {
    const m = createHangMotionState<SkyGhost>();
    const out = createHangMotionFrame<SkyGhost>();
    expect(syncHangMotion(m, 1, g6, 0, false, sameSkyGhost)).toBe(false);
    expect(m.phase).toBe("flight");
    expect(syncHangMotion(m, 1, { zone: 6, slot: { ...S[2], u: S[2].u + 1e-12 } }, 10, false, sameSkyGhost)).toBe(false);
    expect(m.next).toBeNull();
    expect(m.moves).toBe(0);
    stepHangMotion(m, cfg.flight.durationMs, cfg, false, out);
    expect(m.phase).toBe("swing");
    const to: SkyGhost = { zone: 6, slot: S[4] };
    syncHangMotion(m, 1, to, 2000, false, sameSkyGhost);
    expect(m.phase).toBe("move");
    expect(m.moves).toBe(1);
    expect(m.from).toBe(g6);
    stepHangMotion(m, 2000 + cfg.move.durationMs, cfg, false, out);
    expect(m.phase).toBe("swing");
    stepHangMotion(m, 2000 + cfg.move.durationMs + cfg.swing.durationMs, cfg, false, out);
    expect(m.phase).toBe("rest");
    expect(m.slot).toBe(to);
  });

  it("SFL1 a move to another zone during the flight is applied when the flight ends", () => {
    const m = createHangMotionState<SkyGhost>();
    const out = createHangMotionFrame<SkyGhost>();
    syncHangMotion(m, 1, g6, 0, false, sameSkyGhost);
    const g7: SkyGhost = { zone: 7, slot: S[2] };
    syncHangMotion(m, 1, g7, 100, false, sameSkyGhost);
    expect(m.next).toBe(g7);
    stepHangMotion(m, cfg.flight.durationMs, cfg, false, out);
    expect(m.phase).toBe("move");
    expect(m.phaseStartMs).toBe(cfg.flight.durationMs);
    expect(m.slot).toBe(g7);
  });

  it("SFL1 instant: at rest on the slot at once", () => {
    const m = createHangMotionState<SkyGhost>();
    expect(syncHangMotion(m, 1, g6, 0, true, sameSkyGhost)).toBe(true);
    expect(m.phase).toBe("rest");
    expect(m.touchedDown).toBe(true);
  });
});
