// @vitest-environment node
import { describe, expect, it } from "vitest";
import { OrthographicCamera } from "three";
import {
  CAMERA_PAN_MAX_OVERSHOOT,
  CAMERA_PAN_MAX_RELEASE_SPEED,
  CAMERA_PAN_RELEASE_IDLE_MS,
  DEFAULT_VIEW_YAW_RAD,
} from "@/config/camera.config";
import { CHRISTMAS_TREE_RIG } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_CAMERA_OFFSET, CHRISTMAS_TREE_BAND_METRICS } from "@/components/canvas3d/christmas/christmasCamera";
import { wrapAngleRad } from "@/core/interaction";
import { tiersOfBand, treeTierGeometry } from "@/core/world/growingTree";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import { treeSlotPlacement } from "@/core/world/treeOrnaments";
import {
  applyTreeDrag,
  applyTreeRigPose,
  bandAtDepth,
  bandFocusDepth,
  bandTopDepth,
  beginTreeRigFlight,
  clampTreeRigDepth,
  createTreeRigState,
  cutTreeRigTo,
  endTreeDrag,
  endTreeRigFlight,
  getTreeBandPose,
  getTreeCustomizePose,
  getTreeFindMyPose,
  getTreeRotateStepPose,
  getTreeTravelStepPose,
  stepTreeRig,
  treeBandWithHysteresis,
  treeHangBounds,
  treeRigBounds,
  treeRigFocusY,
  treeRigYawTo,
  treeTopY,
  twistTreeRig,
  type TreeRigState,
} from "./treeRig";

const M = CHRISTMAS_TREE_BAND_METRICS;
const cfg = CHRISTMAS_TREE_RIG;
const h = cfg.bandSwitchHysteresis;
const R = cfg.orbitDragRadius;
const c = M.crownBandHeight;
const ALPHA = (cfg.elevationDeg * Math.PI) / 180;
const EPS = 1e-9;
const ZOOM = 50;
const STEP_MS = 16;

const layoutOf = (n: number, b: number) =>
  growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band: b }, 0, CHRISTMAS_STAR_HEIGHT);
const inHalfOpenPi = (a: number) => a > -Math.PI && a <= Math.PI;

function coastToRest(rig: TreeRigState, bounds = treeRigBounds(M, 12), maxSteps = 10_000): number {
  let steps = 0;
  while (rig.phase === "COAST" && steps < maxSteps) {
    stepTreeRig(rig, STEP_MS, bounds, cfg);
    steps += 1;
  }
  return steps;
}

describe("tree rig band geometry (MFW-103)", () => {
  it("TR1 treeTopY equals the layout's top of tier 0", () => {
    for (const n of [1, 3, 12]) expect(Math.abs(treeTopY(M, n) - layoutOf(n, n).treeTopY)).toBeLessThanOrEqual(EPS);
  });

  it("TR2 bandFocusDepth equals treeTopY − layout.focusY for every band; it does not depend on n for an inner band", () => {
    for (const n of [1, 3, 12]) {
      for (let b = 1; b <= n; b++) {
        const expected = treeTopY(M, n) - layoutOf(n, b).focusY;
        expect({ n, b, d: Math.abs(bandFocusDepth(M, n, b) - expected) <= EPS }).toEqual({ n, b, d: true });
      }
    }
    expect(bandFocusDepth(M, 3, 2)).toBe(bandFocusDepth(M, 12, 2));
  });

  it("TR6 bandAtDepth and the band hysteresis", () => {
    const n = 12;
    expect(bandAtDepth(M, n, c)).toBe(1);
    expect(bandAtDepth(M, n, c + 1e-9)).toBe(2);
    expect(bandAtDepth(M, n, 1e6)).toBe(12);
    expect(bandAtDepth(M, n, -5)).toBe(1);
    expect(bandAtDepth(M, n, Number.NaN)).toBe(1);
    expect(treeBandWithHysteresis(M, n, c + h / 2, 1, h)).toBe(1);
    expect(treeBandWithHysteresis(M, n, c + h + 1e-6, 1, h)).toBe(2);
    expect(treeBandWithHysteresis(M, n, c - h / 2, 2, h)).toBe(2);
    expect(treeBandWithHysteresis(M, n, c - h - 1e-6, 2, h)).toBe(1);
    expect(treeBandWithHysteresis(M, n, c + h / 2, 13, h)).toBe(bandAtDepth(M, n, c + h / 2));
    expect(treeBandWithHysteresis(M, n, Number.NaN, 5, h)).toBe(5);
  });
});

describe("tree rig drag, release and coast (MFW-103)", () => {
  it("TR3 bounds run from the band-1 focus to the band-n focus; past max the drag rubber-bands and the release returns", () => {
    const bounds = treeRigBounds(M, 12);
    expect(bounds).toEqual({ minDepth: bandFocusDepth(M, 12, 1), maxDepth: bandFocusDepth(M, 12, 12) });
    expect(Object.isFrozen(bounds)).toBe(true);
    const one = treeRigBounds(M, 1);
    expect(one.minDepth).toBe(one.maxDepth);

    const rig = createTreeRigState(bounds.maxDepth);
    applyTreeDrag(rig, 0, -10_000, ZOOM, 0, bounds, cfg);
    expect(rig.depth).toBeGreaterThan(bounds.maxDepth);
    expect(rig.depth).toBeLessThanOrEqual(bounds.maxDepth + CAMERA_PAN_MAX_OVERSHOOT);
    expect(endTreeDrag(rig, 0, bounds, false)).toBe(true);
    for (let i = 0; i < 300; i++) stepTreeRig(rig, STEP_MS, bounds, cfg);
    expect(rig.depth).toBe(bounds.maxDepth);
    expect(rig.phase).toBe("MANUAL");
  });

  it("TR4 the drag mapping: the surface at R and the trunk follow the finger; bad input changes nothing", () => {
    const bounds = treeRigBounds(M, 12);
    const mid = (bounds.minDepth + bounds.maxDepth) / 2;
    let rig = createTreeRigState(mid);
    applyTreeDrag(rig, 100, 0, ZOOM, 0, bounds, cfg);
    expect(Math.abs(rig.yawRad - wrapAngleRad(-100 / (ZOOM * R)))).toBeLessThanOrEqual(EPS);
    expect(rig.depth).toBe(mid);

    rig = createTreeRigState(mid);
    applyTreeDrag(rig, 0, 50, ZOOM, 0, bounds, cfg);
    expect(Math.abs(rig.depth - (mid - 1 / Math.cos(ALPHA)))).toBeLessThanOrEqual(EPS);

    for (const [dx, zoom] of [
      [10, 0],
      [10, Number.NaN],
      [Number.NaN, ZOOM],
    ] as const) {
      rig = createTreeRigState(mid);
      const before = { ...rig };
      applyTreeDrag(rig, dx, 10, zoom, 0, bounds, cfg);
      expect(rig).toEqual(before);
    }
  });

  it("TR5 the yaw wraps on a drag and on every coast step", () => {
    const bounds = treeRigBounds(M, 12);
    const rig = createTreeRigState(bounds.minDepth);
    rig.yawRad = 3;
    applyTreeDrag(rig, -0.5 * ZOOM * R, 0, ZOOM, 0, bounds, cfg);
    expect(inHalfOpenPi(rig.yawRad)).toBe(true);
    expect(Math.abs(Math.cos(rig.yawRad) - Math.cos(3.5))).toBeLessThanOrEqual(1e-12);
    expect(Math.abs(Math.sin(rig.yawRad) - Math.sin(3.5))).toBeLessThanOrEqual(1e-12);

    const coast = createTreeRigState(bounds.minDepth);
    coast.yawRad = 3.1;
    coast.velocityOrbit = 5;
    coast.phase = "COAST";
    let steps = 0;
    while (coast.phase === "COAST" && steps < 10_000) {
      stepTreeRig(coast, STEP_MS, bounds, cfg);
      expect(inHalfOpenPi(coast.yawRad)).toBe(true);
      steps += 1;
    }
    expect(steps).toBeGreaterThan(1);
    expect(coast.phase).toBe("MANUAL");
  });

  it("TR7 reduced motion: the release cuts into bounds at once and never coasts", () => {
    const bounds = treeRigBounds(M, 12);
    let rig = createTreeRigState(bounds.maxDepth);
    applyTreeDrag(rig, 0, -10_000, ZOOM, 0, bounds, cfg);
    expect(endTreeDrag(rig, 0, bounds, true)).toBe(false);
    expect(rig.phase).toBe("MANUAL");
    expect([rig.velocityOrbit, rig.velocityDepth]).toEqual([0, 0]);
    expect(rig.depth).toBe(bounds.maxDepth);

    rig = createTreeRigState((bounds.minDepth + bounds.maxDepth) / 2);
    applyTreeDrag(rig, 200, 30, ZOOM, 0, bounds, cfg);
    applyTreeDrag(rig, 200, 30, ZOOM, 16, bounds, cfg);
    expect(endTreeDrag(rig, 20, bounds, true)).toBe(false);
    expect(rig.phase).toBe("MANUAL");
  });

  it("TR8 a timely release coasts in the drag direction; a late one does not; the release speed is capped", () => {
    const bounds = treeRigBounds(M, 12);
    const mid = (bounds.minDepth + bounds.maxDepth) / 2;
    let rig = createTreeRigState(mid);
    applyTreeDrag(rig, 20, 0, ZOOM, 0, bounds, cfg);
    applyTreeDrag(rig, 20, 0, ZOOM, 16, bounds, cfg);
    const released = rig.yawRad;
    expect(released).toBeLessThan(0);
    expect(endTreeDrag(rig, 20, bounds, false)).toBe(true);
    stepTreeRig(rig, STEP_MS, bounds, cfg);
    expect(rig.yawRad).toBeLessThan(released);
    coastToRest(rig, bounds);
    expect(rig.phase).toBe("MANUAL");

    rig = createTreeRigState(mid);
    applyTreeDrag(rig, 20, 0, ZOOM, 0, bounds, cfg);
    applyTreeDrag(rig, 20, 0, ZOOM, 16, bounds, cfg);
    expect(endTreeDrag(rig, 16 + CAMERA_PAN_RELEASE_IDLE_MS + 1, bounds, false)).toBe(false);
    expect(rig.phase).toBe("MANUAL");

    rig = createTreeRigState(mid);
    applyTreeDrag(rig, 1e6, 1e6, ZOOM, 0, bounds, cfg);
    applyTreeDrag(rig, 1e6, 1e6, ZOOM, 16, bounds, cfg);
    expect(Math.hypot(rig.velocityOrbit, rig.velocityDepth)).toBeLessThanOrEqual(CAMERA_PAN_MAX_RELEASE_SPEED + EPS);
  });

  it("TR9 growth keeps the depth: the view moves up with the tree by one skirt band and stays on the same tiers", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 3, 2));
    const y3 = treeRigFocusY(rig, treeTopY(M, 3));
    const y4 = treeRigFocusY(rig, treeTopY(M, 4));
    expect(Math.abs(y4 - y3 - M.skirtBandHeight)).toBeLessThanOrEqual(EPS);
    const firstTier = tiersOfBand(CHRISTMAS_TREE, 2)[0];
    const rel = (n: number, y: number) => treeTierGeometry(CHRISTMAS_TREE, firstTier, n).baseY - y;
    expect(Math.abs(rel(3, y3) - rel(4, y4))).toBeLessThanOrEqual(EPS);
    expect(treeBandWithHysteresis(M, 4, rig.depth, 2, h)).toBe(2);
    expect(bandAtDepth(M, 4, rig.depth)).toBe(2);
  });
});

describe("tree rig poses (MFW-103)", () => {
  it("TR10 rotate, travel and customize poses", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 12, 12));
    expect(getTreeRotateStepPose(rig, Math.PI / 4)).toEqual({ yawRad: Math.PI / 4, depth: rig.depth });
    beginTreeRigFlight(rig, getTreeRotateStepPose(rig, Math.PI / 4));
    expect(getTreeRotateStepPose(rig, Math.PI / 4).yawRad).toBe(Math.PI / 2);

    const moving = createTreeRigState(bandFocusDepth(M, 12, 12));
    moving.yawRad = 0.4;
    expect(getTreeTravelStepPose(moving, M, 12, -1)).toEqual({ yawRad: 0.4, depth: bandFocusDepth(M, 12, 11) });
    const top = createTreeRigState(bandFocusDepth(M, 12, 1));
    expect(getTreeTravelStepPose(top, M, 12, -1).depth).toBe(bandFocusDepth(M, 12, 1));
    expect(getTreeBandPose(moving, M, 12, 99).depth).toBe(bandFocusDepth(M, 12, 12));

    const a = createTreeRigState(0);
    a.yawRad = 2.5;
    const pa = getTreeCustomizePose(a, M, 12, 5);
    expect(Math.abs(pa.yawRad - DEFAULT_VIEW_YAW_RAD)).toBeLessThanOrEqual(EPS);
    expect(pa.depth).toBe(bandFocusDepth(M, 12, 5));
    const b = createTreeRigState(0);
    b.yawRad = 7;
    const pb = getTreeCustomizePose(b, M, 12, 5);
    expect(Math.abs(pb.yawRad - 7)).toBeLessThanOrEqual(Math.PI);
    expect(Math.abs(Math.cos(pb.yawRad) - 1)).toBeLessThanOrEqual(EPS);
  });

  it("TR11 applyTreeRigPose orbits at the configured distance and pitch; yaw 0 is CHRISTMAS_CAMERA_OFFSET", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 12, 7));
    const topY = treeTopY(M, 12);
    const focusY = treeRigFocusY(rig, topY);
    const camera = new OrthographicCamera();
    rig.yawRad = 0.7;
    applyTreeRigPose(rig, cfg, topY, camera);
    const p = camera.position;
    expect(Math.abs(Math.atan2(p.x, p.z) - 0.7)).toBeLessThanOrEqual(EPS);
    expect(Math.abs(p.y - focusY - cfg.cameraDistance * Math.sin(ALPHA))).toBeLessThanOrEqual(EPS);
    expect(Math.abs(Math.hypot(p.x, p.y - focusY, p.z) - cfg.cameraDistance)).toBeLessThanOrEqual(EPS);

    rig.yawRad = 0;
    applyTreeRigPose(rig, cfg, topY, camera);
    expect(Math.abs(camera.position.x - CHRISTMAS_CAMERA_OFFSET[0])).toBeLessThanOrEqual(EPS);
    expect(Math.abs(camera.position.y - focusY - CHRISTMAS_CAMERA_OFFSET[1])).toBeLessThanOrEqual(EPS);
    expect(Math.abs(camera.position.z - CHRISTMAS_CAMERA_OFFSET[2])).toBeLessThanOrEqual(EPS);
  });

  it("TR12 twistTreeRig adds the twist (wrapped), ignores NaN and interrupts a flight", () => {
    const rig = createTreeRigState(0);
    twistTreeRig(rig, 0.3);
    expect(Math.abs(rig.yawRad - 0.3)).toBeLessThanOrEqual(EPS);
    rig.yawRad = 3;
    twistTreeRig(rig, 0.3);
    expect(Math.abs(rig.yawRad - wrapAngleRad(3.3))).toBeLessThanOrEqual(EPS);
    const before = rig.yawRad;
    twistTreeRig(rig, Number.NaN);
    expect(rig.yawRad).toBe(before);
    beginTreeRigFlight(rig, { yawRad: 1, depth: 0 });
    twistTreeRig(rig, 0.1);
    expect(rig.stopFlightRequested).toBe(true);
    expect(rig.phase).toBe("MANUAL");
  });

  it("TR13 clampTreeRigDepth cuts an out-of-bounds depth to the bound; inside it is a no-op", () => {
    const bounds = treeRigBounds(M, 3);
    const rig = createTreeRigState(bounds.maxDepth + 5);
    rig.phase = "COAST";
    rig.velocityDepth = 1;
    clampTreeRigDepth(rig, bounds);
    expect(rig.depth).toBe(bounds.maxDepth);
    expect(rig.phase).toBe("MANUAL");
    expect(rig.velocityDepth).toBe(0);

    const inside = createTreeRigState((bounds.minDepth + bounds.maxDepth) / 2);
    inside.phase = "COAST";
    inside.velocityOrbit = 2;
    const snapshot = { ...inside };
    clampTreeRigDepth(inside, bounds);
    expect(inside).toEqual(snapshot);

    const flying = createTreeRigState(bounds.maxDepth + 5);
    beginTreeRigFlight(flying, { yawRad: 0, depth: bounds.maxDepth + 5 });
    clampTreeRigDepth(flying, bounds);
    expect(flying.stopFlightRequested).toBe(true);
    expect(flying.depth).toBe(bounds.maxDepth);
  });

  it("TR14 cutTreeRigTo puts the rig at the pose with no velocity, MANUAL", () => {
    const rig = createTreeRigState(0);
    rig.velocityOrbit = 3;
    rig.velocityDepth = -2;
    beginTreeRigFlight(rig, { yawRad: 2, depth: 4 });
    cutTreeRigTo(rig, { yawRad: 1.25, depth: 3 });
    expect(rig).toMatchObject({
      yawRad: 1.25,
      depth: 3,
      targetYawRad: 1.25,
      targetDepth: 3,
      phase: "MANUAL",
      velocityOrbit: 0,
      velocityDepth: 0,
    });
    expect(Number.isNaN(rig.lastDragTime)).toBe(true);
  });

  it("bandTopDepth is 0 for band 1 and crown + (b − 2)·skirt after", () => {
    expect(bandTopDepth(M, 1)).toBe(0);
    expect(bandTopDepth(M, 2)).toBe(c);
    expect(bandTopDepth(M, 5)).toBe(c + 3 * M.skirtBandHeight);
  });

  it("TR15 endTreeRigFlight ends a flight only at its destination and only in FLIGHT", () => {
    const rig = createTreeRigState(1);
    expect(endTreeRigFlight(rig, 0, 1, 1e-4)).toBe(false);
    expect(rig.phase).toBe("MANUAL");
    beginTreeRigFlight(rig, { yawRad: 2, depth: 5 });
    expect(endTreeRigFlight(rig, 1.5, 5, 1e-4)).toBe(false);
    expect(endTreeRigFlight(rig, Number.NaN, 5, 1e-4)).toBe(false);
    expect(rig.phase).toBe("FLIGHT");
    expect(endTreeRigFlight(rig, 2 + 5e-5, 5 - 5e-5, 1e-4)).toBe(true);
    expect(rig).toMatchObject({ phase: "MANUAL", yawRad: 2, depth: 5 });
  });
});

describe("tree rig hang bounds (MFW-107)", () => {
  it("TR-H1 hang bounds pin the depth on the open band's focus; a vertical drag returns there, a horizontal drag still orbits", () => {
    for (const [n, b] of [
      [3, 3],
      [4, 4],
    ] as const) {
      const bounds = treeHangBounds(M, n, b);
      expect(bounds).toEqual({ minDepth: bandFocusDepth(M, n, b), maxDepth: bandFocusDepth(M, n, b) });
      expect(Object.isFrozen(bounds)).toBe(true);
    }
    const bounds = treeHangBounds(M, 3, 3);
    const rig = createTreeRigState(bounds.minDepth);
    applyTreeDrag(rig, 0, 120, ZOOM, 0, bounds, cfg);
    expect(rig.depth).not.toBe(bounds.minDepth);
    endTreeDrag(rig, 0, bounds, true);
    expect(rig.depth).toBe(bounds.minDepth);
    const yaw = rig.yawRad;
    applyTreeDrag(rig, 60, 0, ZOOM, 100, bounds, cfg);
    expect(rig.yawRad).not.toBe(yaw);
    expect(rig.depth).toBe(bounds.minDepth);
  });
});

describe("getTreeFindMyPose (MFW-111)", () => {
  const RAD = Math.PI / 180;

  it("FP1 reaches the ornament's yaw the shorter way", () => {
    const rig = createTreeRigState(0);
    rig.yawRad = 0;
    expect(Math.abs(getTreeFindMyPose(rig, M, 12, 2, 195).yawRad - -165 * RAD)).toBeLessThanOrEqual(EPS);
    rig.yawRad = 170 * RAD;
    expect(Math.abs(getTreeFindMyPose(rig, M, 12, 2, 195).yawRad - 195 * RAD)).toBeLessThanOrEqual(EPS);
  });

  it("FP2 builds on the running flight's destination yaw, not the current yaw", () => {
    const rig = createTreeRigState(0);
    rig.yawRad = 0;
    beginTreeRigFlight(rig, { yawRad: 1, depth: bandFocusDepth(M, 12, 5) });
    const pose = getTreeFindMyPose(rig, M, 12, 2, 90);
    expect(Math.abs(pose.yawRad - (1 + wrapAngleRad(90 * RAD - 1)))).toBeLessThanOrEqual(EPS);
    rig.yawRad = 3; // a mid-flight current yaw does not matter
    expect(getTreeFindMyPose(rig, M, 12, 2, 90).yawRad).toBe(pose.yawRad);
  });

  it("FP3 the depth is the band focus; bands clamp to [1, n]", () => {
    const rig = createTreeRigState(0);
    expect(getTreeFindMyPose(rig, M, 12, 2, 15).depth).toBe(bandFocusDepth(M, 12, 2));
    expect(getTreeFindMyPose(rig, M, 12, 0, 15).depth).toBe(bandFocusDepth(M, 12, 1));
    expect(getTreeFindMyPose(rig, M, 12, 99, 15).depth).toBe(bandFocusDepth(M, 12, 12));
  });

  it("FP4 a non-finite angle keeps the base yaw; the depth is still the band focus", () => {
    const rig = createTreeRigState(0);
    rig.yawRad = 0.4;
    for (const a of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const pose = getTreeFindMyPose(rig, M, 12, 2, a);
      expect(pose.yawRad).toBe(0.4);
      expect(pose.depth).toBe(bandFocusDepth(M, 12, 2));
    }
  });

  it("FP5 the depth does not shift with N; the camera sits on the ornament's side", () => {
    const rig = createTreeRigState(0);
    const d12 = getTreeFindMyPose(rig, M, 12, 2, 15).depth;
    const d13 = getTreeFindMyPose(rig, M, 13, 2, 15).depth;
    expect(d13).toBe(d12);
    expect(Math.abs(treeTopY(M, 13) - d13 - (treeTopY(M, 12) - d12) - M.skirtBandHeight)).toBeLessThanOrEqual(EPS);

    const camera = new OrthographicCamera();
    for (const angleDeg of [0, 15, 195, 359]) {
      const r = createTreeRigState(0);
      r.yawRad = 0;
      cutTreeRigTo(r, getTreeFindMyPose(r, M, 12, 2, angleDeg));
      applyTreeRigPose(r, cfg, treeTopY(M, 12), camera);
      const p = treeSlotPlacement(CHRISTMAS_TREE, { mode: "CYLINDRICAL_SURFACE", tierId: 5, angleDeg, heightRatio: 0.625 }, "x", "ball_01");
      const cl = Math.hypot(camera.position.x, camera.position.z);
      const pl = Math.hypot(p.x, p.z);
      const cx = camera.position.x / cl;
      const cz = camera.position.z / cl;
      const px = p.x / pl;
      const pz = p.z / pl;
      expect({ angleDeg, cross: Math.abs(cx * pz - cz * px) < 1e-9 }).toEqual({ angleDeg, cross: true });
      expect({ angleDeg, dot: cx * px + cz * pz > 0 }).toEqual({ angleDeg, dot: true });
    }
  });
});

describe("treeRigYawTo (MFW-170)", () => {
  const RAD = Math.PI / 180;

  it("YT1 at rest: the shorter way, signed", () => {
    const rig = createTreeRigState(0);
    expect(treeRigYawTo(rig, 90 * RAD)).toBeCloseTo(90 * RAD, 9);
    expect(treeRigYawTo(rig, 195 * RAD)).toBeCloseTo(-165 * RAD, 9);
    rig.yawRad = 5 * Math.PI; // after full turns
    expect(treeRigYawTo(rig, 195 * RAD)).toBeCloseTo(15 * RAD, 9);
  });

  it("YT2 in a flight: the way round the camera is going, even past half a turn; 0 at its end", () => {
    const rig = createTreeRigState(0);
    beginTreeRigFlight(rig, { yawRad: 170 * RAD, depth: 0 });
    rig.yawRad = 10 * RAD;
    beginTreeRigFlight(rig, getTreeFindMyPose(rig, M, 12, 2, 200));
    expect(treeRigYawTo(rig, 200 * RAD)).toBeCloseTo(190 * RAD, 9);
    rig.yawRad = 200 * RAD;
    expect(treeRigYawTo(rig, 200 * RAD)).toBeCloseTo(0, 9);
  });
});
