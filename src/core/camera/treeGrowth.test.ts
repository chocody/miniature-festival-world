// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_STAR_HEIGHT, CHRISTMAS_TREE_RISE } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { bandHeight, slotsOfBand, treeCoordToWorld } from "@/core/world/growingTree";
import {
  applyTreeGrowthToRig,
  createTreeRiseState,
  startTreeRise,
  stepTreeRise,
  treeGrowthRise,
  treeRiseCameraTopY,
  type TreeRiseState,
} from "./treeGrowth";
import {
  bandAtDepth,
  bandFocusDepth,
  beginTreeRigFlight,
  createTreeRigState,
  cutTreeRigTo,
  treeBandMetrics,
  treeTopY,
} from "./treeRig";

/* MFW-109 (backlog 16.23): the tree rise offset and the camera rule when the band count grows. */

const T = CHRISTMAS_TREE;
const M = treeBandMetrics(T, CHRISTMAS_STAR_HEIGHT);
const S = bandHeight(T, 2);
const CFG = CHRISTMAS_TREE_RISE;
const FRAME_MS = 16;

/** A rise started for S and past its first (non-advancing) frame. */
function runningRise(cameraRides = true): TreeRiseState {
  const r = createTreeRiseState();
  startTreeRise(r, S, cameraRides, false);
  expect(stepTreeRise(r, FRAME_MS, false, CFG)).toBe(true);
  return r;
}

describe("treeGrowth (MFW-109)", () => {
  it("GR1 treeGrowthRise is one skirt band per added band; 0 for no growth or an unknown count", () => {
    expect(treeGrowthRise(M, 3, 4)).toBe(S);
    expect(treeGrowthRise(M, 1, 2)).toBe(S);
    expect(treeGrowthRise(M, 3, 5)).toBe(2 * S);
    expect(treeGrowthRise(M, 4, 4)).toBe(0);
    expect(treeGrowthRise(M, 4, 3)).toBe(0);
    expect(treeGrowthRise(M, Number.NaN, 4)).toBe(0);
  });

  it("GR2 (B) every slot of bands 1–3 is exactly where it was at a rise start; the coords are not touched", () => {
    const d = treeGrowthRise(M, 3, 4);
    for (const b of [1, 2, 3]) {
      for (const c of slotsOfBand(T, b)) {
        const copy = structuredClone(c);
        const w4 = treeCoordToWorld(T, c, 4);
        const w3 = treeCoordToWorld(T, c, 3);
        expect(w4.y - d).toBe(w3.y);
        expect(w4.x).toBe(w3.x);
        expect(w4.z).toBe(w3.z);
        expect(c).toEqual(copy);
      }
    }
  });

  it("GR3 startTreeRise: −S and waiting for its first frame; nothing under reduced motion or for a bad delta", () => {
    const r = createTreeRiseState();
    startTreeRise(r, S, true, false);
    expect(r).toEqual({ offset: -S, velocity: 0, cameraRides: true, awaitingFirstFrame: true });

    const reduced = createTreeRiseState();
    startTreeRise(reduced, S, true, true);
    expect(reduced.offset).toBe(0);
    expect(reduced.velocity).toBe(0);

    for (const bad of [0, -1, Number.NaN]) {
      const u = createTreeRiseState();
      const before = { ...u };
      startTreeRise(u, bad, false, false);
      expect(u).toEqual(before);
    }
  });

  it("GR4 the spring starts where the tree was, never overshoots and rests at 0 within 3 s", () => {
    const r = createTreeRiseState();
    startTreeRise(r, S, true, false);
    expect(stepTreeRise(r, FRAME_MS, false, CFG)).toBe(true);
    expect(r.offset).toBe(-S);
    let elapsed = 0;
    let first = true;
    let moving = true;
    while (moving && elapsed <= 3000) {
      moving = stepTreeRise(r, FRAME_MS, false, CFG);
      elapsed += FRAME_MS;
      expect(r.offset).toBeGreaterThanOrEqual(-S);
      expect(r.offset).toBeLessThanOrEqual(CFG.restEpsilon);
      if (first) {
        expect(r.offset).toBeGreaterThan(-S);
        first = false;
      }
    }
    expect(moving).toBe(false);
    expect(elapsed).toBeLessThanOrEqual(3000);
    expect(r.offset).toBe(0);
    expect(r.velocity).toBe(0);
  });

  it("GR5 frame-rate independent: two 8 ms steps equal one 16 ms step exactly", () => {
    const a = runningRise();
    const b = runningRise();
    stepTreeRise(a, 8, false, CFG);
    stepTreeRise(a, 8, false, CFG);
    stepTreeRise(b, 16, false, CFG);
    expect(a.offset).toBe(b.offset);
    expect(a.velocity).toBe(b.velocity);
  });

  it("GR6 a 60 s step after the first frame ends the rise at rest", () => {
    const r = runningRise();
    expect(stepTreeRise(r, 60_000, false, CFG)).toBe(false);
    expect(r.offset).toBe(0);
    expect(r.velocity).toBe(0);
  });

  it("GR7 (F) reduced motion ends a running rise at once", () => {
    const r = runningRise();
    stepTreeRise(r, FRAME_MS, false, CFG);
    expect(r.offset).not.toBe(0);
    expect(stepTreeRise(r, FRAME_MS, true, CFG)).toBe(false);
    expect(r.offset).toBe(0);
    expect(r.velocity).toBe(0);
  });

  it("GR8 a second rise accumulates with the same kind, restarts with another; the camera top rides only when riding", () => {
    const r = runningRise(true);
    stepTreeRise(r, 100, false, CFG);
    const offset = r.offset;
    const velocity = r.velocity;
    expect(velocity).not.toBe(0);
    startTreeRise(r, S, true, false);
    expect(r.offset).toBe(offset - S);
    expect(r.velocity).toBe(velocity);
    expect(treeRiseCameraTopY(M, 4, r)).toBe(treeTopY(M, 4) + r.offset);

    stepTreeRise(r, FRAME_MS, false, CFG);
    stepTreeRise(r, 100, false, CFG);
    startTreeRise(r, S, false, false);
    expect(r.offset).toBe(-S);
    expect(r.velocity).toBe(0);
    expect(r.cameraRides).toBe(false);
    expect(treeRiseCameraTopY(M, 4, r)).toBe(treeTopY(M, 4));
  });

  describe("GR9 the camera rule", () => {
    it("(a) a viewer on band 2 of 3 is left alone", () => {
      const rig = createTreeRigState(bandFocusDepth(M, 3, 2));
      const before = { ...rig };
      expect(applyTreeGrowthToRig(rig, M, 3, 4)).toEqual({ followsNewest: false, flyTo: null });
      expect(rig).toEqual(before);
    });

    it("(b) a viewer on the newest band is held in world space and lands on the new newest band's focus", () => {
      const old = bandFocusDepth(M, 3, 3);
      const rig = createTreeRigState(old);
      expect(applyTreeGrowthToRig(rig, M, 3, 4)).toEqual({ followsNewest: true, flyTo: null });
      expect(rig.depth).toBe(bandFocusDepth(M, 4, 4));
      expect(treeTopY(M, 4) - rig.depth).toBe(treeTopY(M, 3) - old);
    });

    it("(c) 1 → 2 from the crown follows into band 2", () => {
      const old = bandFocusDepth(M, 1, 1);
      const rig = createTreeRigState(old);
      const o = applyTreeGrowthToRig(rig, M, 1, 2);
      expect(o.followsNewest).toBe(true);
      expect(rig.depth).toBe(old + S);
      if (o.flyTo) cutTreeRigTo(rig, o.flyTo);
      expect(bandAtDepth(M, 2, rig.depth)).toBe(2);
    });

    it("(d) a flight to the newest band is stopped, held in world space and redirected to the new newest band", () => {
      const mid = bandFocusDepth(M, 3, 2);
      const rig = createTreeRigState(mid);
      beginTreeRigFlight(rig, { yawRad: 1, depth: bandFocusDepth(M, 3, 3) });
      const o = applyTreeGrowthToRig(rig, M, 3, 4);
      expect(o).toEqual({ followsNewest: true, flyTo: { yawRad: 1, depth: bandFocusDepth(M, 4, 4) } });
      expect(rig.phase).toBe("MANUAL");
      expect(rig.stopFlightRequested).toBe(true);
      expect(rig.depth).toBe(mid + S);
      expect(rig.targetDepth).toBe(mid + S);
      expect(rig.velocityDepth).toBe(0);
    });

    it("(e) a flight to another band is left alone", () => {
      const rig = createTreeRigState(bandFocusDepth(M, 3, 3));
      beginTreeRigFlight(rig, { yawRad: 0.5, depth: bandFocusDepth(M, 3, 1) });
      const before = { ...rig };
      expect(applyTreeGrowthToRig(rig, M, 3, 4)).toEqual({ followsNewest: false, flyTo: null });
      expect(rig.phase).toBe("FLIGHT");
      expect(rig).toEqual(before);
    });

    it("(f) a COAST on the newest band keeps coasting with its velocities", () => {
      const old = bandFocusDepth(M, 3, 3);
      const rig = createTreeRigState(old);
      rig.phase = "COAST";
      rig.velocityDepth = 0.5;
      rig.velocityOrbit = -0.25;
      const o = applyTreeGrowthToRig(rig, M, 3, 4);
      expect(o.followsNewest).toBe(true);
      expect(rig.depth).toBe(old + S);
      expect(rig.phase).toBe("COAST");
      expect(rig.velocityDepth).toBe(0.5);
      expect(rig.velocityOrbit).toBe(-0.25);
    });

    it("(g) no growth: nothing happens", () => {
      const rig = createTreeRigState(bandFocusDepth(M, 4, 4));
      const before = { ...rig };
      expect(applyTreeGrowthToRig(rig, M, 4, 4)).toEqual({ followsNewest: false, flyTo: null });
      expect(applyTreeGrowthToRig(rig, M, 4, 3)).toEqual({ followsNewest: false, flyTo: null });
      expect(rig).toEqual(before);
    });
  });
});
